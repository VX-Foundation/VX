interface NodeFs {
  readdirSync?: (...args: unknown[]) => string[];
  statSync?: (...args: unknown[]) => { isDirectory: () => boolean; isFile: () => boolean };
  readFileSync?: (...args: unknown[]) => string;
  realpathSync?: (...args: unknown[]) => string;
}

interface NodePath {
  join?: (...args: string[]) => string;
  posix?: {
    join?: (...args: string[]) => string;
  };
}

function getNodeFs(): NodeFs | null {
  try {
    if (typeof process !== 'undefined' && process.versions?.node) {
      if (typeof process.getBuiltinModule === 'function') {
        const fsMod = process.getBuiltinModule('node:fs');
        if (fsMod) return fsMod as unknown as NodeFs;
      }
      return null;
    }
    return null;
  } catch {
    return null;
  }
}

function getNodePath(): NodePath | null {
  try {
    if (typeof process !== 'undefined' && process.versions?.node) {
      if (typeof process.getBuiltinModule === 'function') {
        const pathMod = process.getBuiltinModule('node:path');
        if (pathMod) return pathMod as unknown as NodePath;
      }
      return null;
    }
    return null;
  } catch {
    return null;
  }
}

const fs = {
  readdirSync: (...args: unknown[]) => getNodeFs()?.readdirSync?.(...args) ?? [],
  statSync: (...args: unknown[]) => getNodeFs()?.statSync?.(...args) ?? { isDirectory: () => false, isFile: () => false },
  readFileSync: (...args: unknown[]) => getNodeFs()?.readFileSync?.(...args) ?? '',
  realpathSync: (...args: unknown[]) => {
    const res = (getNodeFs()?.realpathSync?.(...args) ?? (args[0] as string)) as string;
    return typeof res === 'string' ? res.replace(/\\/g, '/') : res;
  }
};

const path = {
  join: (...args: string[]) => getNodePath()?.join?.(...args) ?? args.join('/').replace(/\/+/g, '/'),
  posix: {
    join: (...args: string[]) => getNodePath()?.posix?.join?.(...args) ?? args.join('/').replace(/\/+/g, '/')
  }
};
import { parse } from '@vx-foundation/language';
import type { MetaBlockNode, ProgramNode, ScriptBlockNode, SEOMetadata, ViewBlockNode, ViewNode } from '@vx-foundation/types';
import { mergeRouteMetadata } from '../metadata-merge.js';
import type {
  EndpointRecord,
  RouteAccessPolicy,
  RouteActionDeclaration,
  RouteFormDeclaration,
  RouteDataDeclaration,
  RouteDiagnostic,
  RouteParameter,
  RouteRecord
} from '../types.js';
import { parseRoutePath } from './segments.js';
import type { ScannerFileSystem } from './scanner.js';

export type ModuleData = {
  queries: RouteDataDeclaration[];
  actions: RouteActionDeclaration[];
  forms: RouteFormDeclaration[];
  metadata: SEOMetadata;
  access?: RouteAccessPolicy | undefined;
};

export function analyzeVXModule(
  filePath: string,
  source: string,
  parameters: RouteParameter[],
  layout: boolean,
  diagnostics: RouteDiagnostic[]
): ModuleData {
  const result = parse(source, filePath);
  for (const diagnostic of result.diagnostics) {
    diagnostics.push({ code: diagnostic.code, severity: diagnostic.severity === 'error' ? 'error' : 'warning', message: diagnostic.message, filePath });
  }
  const script = (result.ast as ProgramNode).blocks.find((block): block is ScriptBlockNode => block.kind === 'ScriptBlock');
  const metadata = staticMetadata(result.ast.blocks.find((block): block is MetaBlockNode => block.kind === 'MetaBlock'));
  if (!script) {
    if (parameters.length > 0 && !layout) validateParameterProps([], parameters, filePath, diagnostics);
    return { ...emptyData(), metadata };
  }
  const props = script.statements.filter((statement) => statement.kind === 'PropDeclaration');
  if (!layout) validateParameterProps(props.map((prop) => ({ name: prop.name, type: prop.typeAnnotation.text, required: !prop.defaultValue })), parameters, filePath, diagnostics);
  const queries = script.statements
    .filter((statement) => statement.kind === 'QueryDeclaration')
    .map((query) => ({ name: query.name, side: query.side, modulePath: filePath }));
  const actions = script.statements
    .filter((statement) => statement.kind === 'ActionDeclaration')
    .map((action) => ({ name: action.name, side: action.side, modulePath: filePath }));
  const forms = script.statements
    .filter((statement) => statement.kind === 'FormDeclaration' && statement.options.some((option) => option.name === 'action'))
    .map((form) => ({ name: form.name!, modulePath: filePath }));
  const access = extractScriptAccess(script, filePath, diagnostics);
  return { queries, actions, forms, metadata, ...(access ? { access } : {}) };
}

export function analyzeLayout(
  filePath: string,
  fileSystem: ScannerFileSystem,
  diagnostics: RouteDiagnostic[],
  cache: Map<string, ModuleData>
): ModuleData {
  const cached = cache.get(filePath);
  if (cached) return cached;
  const source = readSource(filePath, fileSystem, diagnostics);
  if (source === undefined) return emptyData();
  const result = parse(source, filePath);
  for (const diagnostic of result.diagnostics) {
    diagnostics.push({ code: diagnostic.code, severity: diagnostic.severity === 'error' ? 'error' : 'warning', message: diagnostic.message, filePath });
  }
  const script = result.ast.blocks.find((block): block is ScriptBlockNode => block.kind === 'ScriptBlock');
  const metadata = staticMetadata(result.ast.blocks.find((block): block is MetaBlockNode => block.kind === 'MetaBlock'));
  const view = result.ast.blocks.find((block): block is ViewBlockNode => block.kind === 'ViewBlock');
  const outlet = script?.statements.find((statement) => statement.kind === 'ContentDeclaration' && statement.name === 'route');
  const rendersOutlet = view ? containsContentRegion(view.children, 'route') : false;
  if (!outlet || !rendersOutlet) {
    diagnostics.push({
      code: 'VX_ROUTE_LAYOUT_OUTLET', severity: 'error',
      message: "Route layout must declare 'content route: required' and render Content(route).", filePath,
      suggestion: "Add 'content route: required' to #script and Content(route) to #view."
    });
  }
  const access = extractScriptAccess(script, filePath, diagnostics);
  const data: ModuleData = script ? {
    queries: script.statements.filter((statement) => statement.kind === 'QueryDeclaration').map((query) => ({ name: query.name, side: query.side, modulePath: filePath })),
    actions: script.statements.filter((statement) => statement.kind === 'ActionDeclaration').map((action) => ({ name: action.name, side: action.side, modulePath: filePath })),
    forms: script.statements.filter((statement) => statement.kind === 'FormDeclaration' && statement.options.some((option) => option.name === 'action')).map((form) => ({ name: form.name!, modulePath: filePath })),
    metadata,
    ...(access ? { access } : {})
  } : { ...emptyData(), metadata };
  cache.set(filePath, data);
  return data;
}


function containsContentRegion(nodes: readonly ViewNode[], name: string): boolean {
  for (const node of nodes) {
    if (node.kind === 'Widget') {
      if (node.tagName === 'Content' && node.isCall && node.callArgument?.text.trim() === name) return true;
      if (node.contentRegions.some((region) => region.name === name)) return true;
      if (containsContentRegion(node.children, name)) return true;
      if (node.contentRegions.some((region) => containsContentRegion(region.children, name))) return true;
      continue;
    }
    if (node.kind === 'IfBlock') {
      if (node.branches.some((branch) => containsContentRegion(branch.children, name))) return true;
      continue;
    }
    if (node.kind === 'WhenBlock') {
      if (node.branches.some((branch) => containsContentRegion(branch.children, name))) return true;
      if (node.fallback && containsContentRegion(node.fallback, name)) return true;
      continue;
    }
    if (node.kind === 'KeyedCollection') {
      if (containsContentRegion(node.children, name)) return true;
      if (node.fallbacks.some((fallback) => containsContentRegion(fallback.children, name))) return true;
    }
  }
  return false;
}

export function mergeModuleData(entries: readonly ModuleData[]): ModuleData {
  const access = entries.reduce<RouteAccessPolicy | undefined>((current, entry) => {
    if (!entry.access) return current;
    if (!current) return entry.access;
    const auth = entry.access.auth ?? current.auth;
    const roles = entry.access.roles ?? current.roles;
    const permissions = entry.access.permissions ?? current.permissions;
    const redirectTo = entry.access.redirectTo ?? current.redirectTo;
    const statusCode = entry.access.statusCode ?? current.statusCode;
    const returnToParam = entry.access.returnToParam ?? current.returnToParam;
    const merged: RouteAccessPolicy = {
      ...(auth !== undefined ? { auth } : {}),
      ...(roles !== undefined ? { roles } : {}),
      ...(permissions !== undefined ? { permissions } : {}),
      ...(redirectTo !== undefined ? { redirectTo } : {}),
      ...(statusCode !== undefined ? { statusCode } : {}),
      ...(returnToParam !== undefined ? { returnToParam } : {})
    };
    return merged;
  }, undefined);

  return {
    queries: entries.flatMap((entry) => entry.queries),
    actions: entries.flatMap((entry) => entry.actions),
    forms: entries.flatMap((entry) => entry.forms),
    metadata: entries.reduce<SEOMetadata>((current, entry) => mergeRouteMetadata(current, entry.metadata), {}),
    ...(access ? { access } : {})
  };
}

function extractScriptAccess(
  script: ScriptBlockNode | undefined,
  filePath: string,
  diagnostics: RouteDiagnostic[]
): RouteAccessPolicy | undefined {
  if (!script) return undefined;
  let access: RouteAccessPolicy | undefined;
  for (const statement of script.statements) {
    if (statement.kind === 'LifecycleDirective' && statement.name === 'auth') {
      const problems: string[] = [];
      const parsed = parseAuthDirectiveBody(statement.body, problems);
      if (!parsed && problems.length === 0) problems.push('the directive declares no access rule');
      for (const problem of problems) {
        diagnostics.push({
          code: 'VX_ROUTE_AUTH_INVALID',
          severity: 'error',
          message: `@auth could not be applied: ${problem}.`,
          filePath,
          suggestion: 'Use one entry per line with literal values, for example auth: "authenticated", roles: ["admin"], permissions: ["billing:read"], redirectTo: "/login".'
        });
      }
      // Never let an access declaration that was not understood leave the route open.
      access = { ...access, ...parsed, ...(problems.length > 0 ? { auth: 'authenticated' as const } : {}) };
    } else if (statement.kind === 'ConstDeclaration') {
      if (statement.name === 'auth' && statement.initializer) {
        const val = extractStringLiteral(statement.initializer.text);
        if (val === 'authenticated' || val === 'public') {
          access = { ...access, auth: val };
        }
      } else if (statement.name === 'roles' && statement.initializer) {
        const list = extractStringArray(statement.initializer.text);
        if (list.length) access = { ...access, roles: list };
      } else if (statement.name === 'permissions' && statement.initializer) {
        const list = extractStringArray(statement.initializer.text);
        if (list.length) access = { ...access, permissions: list };
      } else if (statement.name === 'redirectTo' && statement.initializer) {
        const val = extractStringLiteral(statement.initializer.text);
        if (val) access = { ...access, redirectTo: val };
      }
    }
  }
  return access;
}

function extractStringLiteral(text: string): string | undefined {
  let trimmed = text.trim();
  if (trimmed.endsWith(';')) trimmed = trimmed.slice(0, -1).trim();
  if (trimmed.endsWith(',')) trimmed = trimmed.slice(0, -1).trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1);
  }
  return undefined;
}

function extractStringArray(text: string): readonly string[] {
  let trimmed = text.trim();
  if (trimmed.endsWith(';')) trimmed = trimmed.slice(0, -1).trim();
  if (trimmed.endsWith(',')) trimmed = trimmed.slice(0, -1).trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    return inner
      .split(',')
      .map((item) => extractStringLiteral(item.trim()))
      .filter((item): item is string => Boolean(item));
  }
  return [];
}

function isStringLiteralArray(text: string): boolean {
  let trimmed = text.trim();
  if (trimmed.endsWith(';') || trimmed.endsWith(',')) trimmed = trimmed.slice(0, -1).trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) return false;
  const items = trimmed.slice(1, -1).split(',').map((item) => item.trim()).filter(Boolean);
  return items.length > 0 && items.every((item) => extractStringLiteral(item) !== undefined);
}

function parseAuthDirectiveBody(body: string, problems: string[]): RouteAccessPolicy | undefined {
  const directLiteral = extractStringLiteral(body);
  if (directLiteral === 'authenticated' || directLiteral === 'public') {
    return { auth: directLiteral };
  }

  let auth: 'public' | 'authenticated' | undefined;
  let roles: string[] | undefined;
  let permissions: string[] | undefined;
  let redirectTo: string | undefined;

  for (const line of body.split('\n')) {
    let trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;
    if (trimmed.endsWith(',')) trimmed = trimmed.slice(0, -1).trim();
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) { problems.push(`'${trimmed}' is not a 'name: value' entry`); continue; }
    let key = trimmed.slice(0, colonIdx).trim();
    if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
      key = key.slice(1, -1).trim();
    }
    const valText = trimmed.slice(colonIdx + 1).trim();
    if (key === 'auth') {
      const parsed = extractStringLiteral(valText);
      if (parsed === 'public' || parsed === 'authenticated') auth = parsed;
      else problems.push(`auth must be "public" or "authenticated", received ${valText}`);
    } else if (key === 'roles' || key === 'permissions') {
      const arr = extractStringArray(valText);
      if (arr.length === 0 || !isStringLiteralArray(valText)) problems.push(`${key} must be a non-empty array of string literals on one line, received ${valText}`);
      else if (key === 'roles') roles = [...arr];
      else permissions = [...arr];
    } else if (key === 'redirectTo') {
      redirectTo = extractStringLiteral(valText);
      if (!redirectTo) problems.push(`redirectTo must be a string literal, received ${valText}`);
    } else {
      problems.push(`'${key}' is not an access rule`);
    }
  }

  if (!auth && !roles?.length && !permissions?.length && !redirectTo) return undefined;
  return {
    ...(auth ? { auth } : {}),
    ...(roles?.length ? { roles: Object.freeze(roles) } : {}),
    ...(permissions?.length ? { permissions: Object.freeze(permissions) } : {}),
    ...(redirectTo ? { redirectTo } : {})
  };
}

function staticMetadata(block: MetaBlockNode | undefined): SEOMetadata {
  if (!block) return Object.freeze({});
  const output: Record<string, unknown> = {};
  for (const entry of block.entries) {
    const text = entry.expression.text.trim();
    try {
      output[entry.name] = JSON.parse(text);
    } catch {
      // Dynamic expressions are resolved by the compiled page/layout module.
    }
  }
  return Object.freeze(output) as SEOMetadata;
}

function validateParameterProps(
  props: Array<{ name: string; type: string; required: boolean }>,
  parameters: RouteParameter[],
  filePath: string,
  diagnostics: RouteDiagnostic[]
): void {
  for (const parameter of parameters) {
    const prop = props.find((candidate) => candidate.name === parameter.name);
    if (!prop) {
      diagnostics.push({
        code: 'VX_ROUTE_PARAMETER_PROP_MISSING', severity: 'error',
        message: `Route parameter '${parameter.name}' is not declared as a page prop.`, filePath,
        suggestion: `Declare 'prop ${parameter.name}: ${expectedVXType(parameter)}'.`
      });
      continue;
    }
    const expected = expectedVXType(parameter).toLowerCase();
    if (normalizeType(prop.type) !== expected) {
      diagnostics.push({
        code: 'VX_ROUTE_PARAMETER_PROP_TYPE', severity: 'error',
        message: `Route parameter '${parameter.name}' uses '${parameter.kind}' but page prop type is '${prop.type}'.`, filePath,
        suggestion: `Use '${expectedVXType(parameter)}' for this route prop.`
      });
    }
    if (!parameter.optional && !prop.required) {
      diagnostics.push({ code: 'VX_ROUTE_PARAMETER_PROP_OPTIONAL', severity: 'error', message: `Required route parameter '${parameter.name}' cannot use a defaulted page prop.`, filePath });
    }
  }
}

function expectedVXType(parameter: RouteParameter): string {
  if (parameter.catchAll) return 'String';
  if (parameter.kind === 'integer') return 'Int';
  if (parameter.kind === 'number') return 'Float';
  if (parameter.kind === 'boolean') return 'Bool';
  return 'String';
}

function normalizeType(value: string): string {
  return value.replace(/\s+/g, '').toLowerCase();
}

export function validateServerPolicies(routes: readonly RouteRecord[], diagnostics: RouteDiagnostic[]): void {
  for (const route of routes) {
    const filePath = route.pagePath ?? route.path;
    const { render, streaming, generation } = route.policy;
    if (render === 'static' && generation.mode === 'dynamic') {
      diagnostics.push({
        code: 'VX_ROUTE_STATIC_GENERATION_REQUIRED', severity: 'error', filePath,
        message: `Static route '${route.path}' must use static or incremental generation.`,
        suggestion: "Set generation.mode to 'static' or 'incremental'."
      });
    }
    if (generation.mode !== 'dynamic' && render === 'client') {
      diagnostics.push({
        code: 'VX_ROUTE_GENERATION_CLIENT_ONLY', severity: 'error', filePath,
        message: `Generated route '${route.path}' cannot use client-only rendering.`,
        suggestion: "Use render 'server' or 'static' so the adapter can produce HTML."
      });
    }
    if (streaming === 'stream' && render !== 'server') {
      diagnostics.push({
        code: 'VX_ROUTE_STREAMING_RENDER', severity: 'error', filePath,
        message: `Streaming route '${route.path}' must use server rendering.`,
        suggestion: "Set render to 'server' or streaming to 'blocking'."
      });
    }
    if (streaming === 'stream' && generation.mode !== 'dynamic') {
      diagnostics.push({
        code: 'VX_ROUTE_STREAMING_GENERATION', severity: 'error', filePath,
        message: `Streaming route '${route.path}' cannot be statically or incrementally generated.`,
        suggestion: "Use generation.mode 'dynamic' for streamed responses."
      });
    }
    if (streaming === 'stream' && route.policy.cache && route.policy.cache.strategy !== 'none') {
      diagnostics.push({
        code: 'VX_ROUTE_STREAMING_CACHE_BOUNDARY_REQUIRED', severity: 'error', filePath,
        message: `Streaming route '${route.path}' cannot cache the complete route response.`,
        suggestion: "Set route cache strategy to 'none'. Fragment-level streamed cache boundaries will be handled by the Render Graph."
      });
    }
    if ((route.forms?.length ?? 0) > 0 && generation.mode !== 'dynamic') {
      diagnostics.push({
        code: 'VX_ROUTE_FORM_DYNAMIC_REQUIRED', severity: 'error', filePath,
        message: `Route '${route.path}' contains a server form and must use dynamic generation so each browser receives a bound CSRF token.`,
        suggestion: "Set generation.mode to 'dynamic', or move the form to a dynamic child route."
      });
    }
    if ((route.forms?.length ?? 0) > 0 && route.policy.cache && route.policy.cache.strategy !== 'none') {
      diagnostics.push({
        code: 'VX_ROUTE_FORM_CACHE_UNSAFE', severity: 'error', filePath,
        message: `Route '${route.path}' contains a server form and cannot cache the complete route response.`,
        suggestion: "Set route cache strategy to 'none', or move cacheable content into a separate fragment boundary."
      });
    }
    if (generation.mode === 'dynamic') continue;
    if (route.parameters.length > 0 && generation.entries.length === 0) {
      diagnostics.push({
        code: 'VX_ROUTE_GENERATION_ENTRIES_REQUIRED', severity: 'error', filePath,
        message: `Generated dynamic route '${route.path}' requires explicit generation.entries.`,
        suggestion: 'Provide one entry object for every path that must be generated.'
      });
      continue;
    }
    const seen = new Set<string>();
    for (const entry of generation.entries) {
      const unknown = Object.keys(entry).filter((name) => !route.parameters.some((parameter) => parameter.name === name));
      const missing = route.parameters.filter((parameter) => !parameter.optional && entry[parameter.name] === undefined).map((parameter) => parameter.name);
      if (unknown.length > 0 || missing.length > 0) {
        diagnostics.push({
          code: 'VX_ROUTE_GENERATION_ENTRY_INVALID', severity: 'error', filePath,
          message: `Generation entry for '${route.path}' has ${unknown.length ? `unknown parameters: ${unknown.join(', ')}` : `missing parameters: ${missing.join(', ')}`}.`,
          suggestion: 'Each generation entry must match the typed route parameter contract exactly.'
        });
        continue;
      }
      try {
        const pathname = generationEntryPath(route, entry);
        if (seen.has(pathname)) throw new Error(`duplicate generated pathname '${pathname}'`);
        seen.add(pathname);
      } catch (cause) {
        diagnostics.push({
          code: 'VX_ROUTE_GENERATION_ENTRY_TYPE', severity: 'error', filePath,
          message: `Invalid generation entry for '${route.path}': ${message(cause)}.`,
          suggestion: 'Use values that satisfy each route parameter type.'
        });
      }
    }
  }
}

function generationEntryPath(route: RouteRecord, entry: Readonly<Record<string, string | number | boolean>>): string {
  const parts: string[] = [];
  for (const segment of route.segments) {
    if (segment.kind === 'static') { parts.push(encodeURIComponent(segment.value)); continue; }
    const parameter = segment.parameter!;
    const value = entry[parameter.name];
    if (value === undefined) { if (parameter.optional) continue; throw new Error(`parameter '${parameter.name}' is required`); }
    if (parameter.kind === 'integer' && (typeof value !== 'number' || !Number.isSafeInteger(value))) throw new Error(`parameter '${parameter.name}' requires a safe integer`);
    if (parameter.kind === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) throw new Error(`parameter '${parameter.name}' requires a finite number`);
    if (parameter.kind === 'boolean' && typeof value !== 'boolean') throw new Error(`parameter '${parameter.name}' requires a boolean`);
    if (!['integer', 'number', 'boolean'].includes(parameter.kind) && typeof value !== 'string') throw new Error(`parameter '${parameter.name}' requires a string`);
    const text = String(value);
    if (parameter.kind === 'slug' && !/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(text)) throw new Error(`parameter '${parameter.name}' requires a slug`);
    if (parameter.kind === 'uuid' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text)) throw new Error(`parameter '${parameter.name}' requires a UUID`);
    parts.push(parameter.catchAll ? text.split('/').filter(Boolean).map(encodeURIComponent).join('/') : encodeURIComponent(text));
  }
  return parts.length === 0 ? '/' : `/${parts.join('/')}`;
}

export function detectRouteConflicts(routes: RouteRecord[], diagnostics: RouteDiagnostic[]): void {
  const exact = new Map<string, RouteRecord>();
  const folded = new Map<string, RouteRecord>();
  const insensitive = new Map<string, RouteRecord>();
  for (const route of routes) {
    const exactSignature = routeShape(route.segments, false);
    const foldedSignature = routeShape(route.segments, true);
    const caseSensitive = route.policy.navigation?.caseSensitive ?? true;
    const previous = exact.get(exactSignature) ?? (caseSensitive ? insensitive.get(foldedSignature) : folded.get(foldedSignature));
    if (previous) {
      diagnostics.push({
        code: 'VX_ROUTE_COLLISION', severity: 'error',
        message: `Route '${route.path}' conflicts with '${previous.path}' because both match the same URL shape.`,
        filePath: route.pagePath ?? route.policy.redirect?.to ?? route.path,
        suggestion: 'Rename one static or dynamic segment or use compatible case-sensitivity policies.'
      });
    }
    if (!exact.has(exactSignature)) exact.set(exactSignature, route);
    if (!folded.has(foldedSignature)) folded.set(foldedSignature, route);
    if (!caseSensitive && !insensitive.has(foldedSignature)) insensitive.set(foldedSignature, route);
  }
}


export function detectRouteNameConflicts(routes: RouteRecord[], diagnostics: RouteDiagnostic[]): void {
  const names = new Map<string, RouteRecord>();
  for (const route of routes) {
    if (!route.name) continue;
    const previous = names.get(route.name);
    if (!previous) { names.set(route.name, route); continue; }
    diagnostics.push({
      code: 'VX_ROUTE_NAME_COLLISION', severity: 'error',
      message: `Route name '${route.name}' is used by both '${previous.path}' and '${route.path}'.`,
      filePath: route.pagePath ?? route.path,
      suggestion: 'Assign a unique name in the route configuration.'
    });
  }
}

export function detectEndpointConflicts(endpoints: EndpointRecord[], diagnostics: RouteDiagnostic[]): void {
  const seen = new Map<string, EndpointRecord>();
  for (const endpoint of endpoints) {
    const key = routeShape(endpoint.segments);
    const previous = seen.get(key);
    if (!previous) { seen.set(key, endpoint); continue; }
    const methods = endpoint.methods.filter((method) => previous.methods.includes(method));
    if (methods.length > 0) {
      diagnostics.push({
        code: 'VX_ROUTE_ENDPOINT_COLLISION', severity: 'error',
        message: `Endpoint '${endpoint.path}' conflicts with '${previous.path}' for methods: ${methods.join(', ')}.`,
        filePath: endpoint.modulePath,
        suggestion: 'Rename one endpoint segment or separate the overlapping HTTP methods.'
      });
    }
  }
}

function routeShape(segments: readonly RouteRecord['segments'][number][], foldCase = false): string {
  return segments.map((segment) => segment.kind === 'static'
    ? `s:${foldCase ? segment.value.toLocaleLowerCase() : segment.value}`
    : segment.kind === 'parameter'
      ? 'p'
      : `c:${segment.parameter?.optional ? 'o' : 'r'}`).join('/');
}

export function validateRouteActionNames(actions: readonly RouteActionDeclaration[], filePath: string, diagnostics: RouteDiagnostic[]): void {
  const owners = new Map<string, string>();
  for (const action of actions) {
    const previous = owners.get(action.name);
    if (!previous) {
      owners.set(action.name, action.modulePath);
      continue;
    }
    if (previous === action.modulePath) continue;
    diagnostics.push({
      code: 'VX_ROUTE_ACTION_COLLISION', severity: 'error',
      message: `Route action '${action.name}' is exported by both '${previous}' and '${action.modulePath}'.`,
      filePath,
      suggestion: 'Rename one action so the route action surface remains unambiguous.'
    });
  }
}

export function safeParsePath(parts: string[], filePath: string, diagnostics: RouteDiagnostic[]) {
  try { return parseRoutePath(parts); }
  catch (cause) {
    diagnostics.push({ code: 'VX_ROUTE_SEGMENT_INVALID', severity: 'error', message: message(cause), filePath });
    return undefined;
  }
}

export function createFileSystem(overrides?: Partial<ScannerFileSystem>): ScannerFileSystem {
  return {
    readdirSync: overrides?.readdirSync ?? fs.readdirSync,
    statSync: overrides?.statSync ?? fs.statSync,
    readFileSync: overrides?.readFileSync ?? fs.readFileSync,
    realpathSync: overrides?.realpathSync ?? fs.realpathSync
  };
}

export function reserveGraphEntry(current: number, maximum: number, label: string, filePath: string, diagnostics: RouteDiagnostic[]): boolean {
  if (current < maximum) return true;
  diagnostics.push({
    code: 'VX_ROUTE_GRAPH_SIZE', severity: 'error',
    message: `Application exceeds the maximum of ${maximum} ${label}.`, filePath
  });
  return false;
}

export function exclusiveReservedFile(names: Set<string>, directory: string, candidates: string[], code: string, diagnostics: RouteDiagnostic[]): string | undefined {
  const present = candidates.filter((candidate) => names.has(candidate));
  if (present.length > 1) diagnostics.push({ code, severity: 'error', message: `Directory defines conflicting reserved files: ${present.join(', ')}.`, filePath: directory });
  if (!present[0]) return undefined;
  const joined = directory.startsWith('/') ? path.posix.join(directory, present[0]) : path.join(directory, present[0]);
  return joined.replace(/\\/g, '/');
}

export function validateUtilityModule(
  filePath: string,
  kind: 'loader' | 'middleware',
  fileSystem: ScannerFileSystem,
  diagnostics: RouteDiagnostic[],
  validated: Set<string>
): void {
  if (validated.has(filePath)) return;
  validated.add(filePath);
  const source = readSource(filePath, fileSystem, diagnostics);
  if (source === undefined) return;
  const valid = kind === 'loader'
    ? /\bexport\s+(?:async\s+)?(?:function|const|let|var)\s+load\b/.test(source)
    : /\bexport\s+(?:default\s+|(?:async\s+)?(?:function|const|let|var)\s+middleware\b)/.test(source);
  if (valid) return;
  diagnostics.push({
    code: kind === 'loader' ? 'VX_ROUTE_LOADER_EXPORT' : 'VX_ROUTE_MIDDLEWARE_EXPORT',
    severity: 'error',
    message: kind === 'loader'
      ? 'Route loader module must export load(context).'
      : 'Route middleware module must export middleware(context, next) or a default middleware function.',
    filePath
  });
}

export function readSource(filePath: string, fileSystem: ScannerFileSystem, diagnostics: RouteDiagnostic[]): string | undefined {
  try { return fileSystem.readFileSync(filePath, 'utf8') as string; }
  catch (cause) {
    diagnostics.push({ code: 'VX_ROUTE_SOURCE_READ', severity: 'error', message: `Unable to read route source: ${message(cause)}`, filePath });
    return undefined;
  }
}

export function routeId(routePath: string): string {
  return routePath === '/' ? 'root' : `route:${routePath}`;
}

export function routeName(routePath: string): string {
  if (routePath === '/') return 'home';
  return routePath.slice(1).replace(/[:*?]+/g, '').replace(/\/+/g, '.').replace(/[^A-Za-z0-9_.-]+/g, '-');
}

export function isRouteGroup(name: string): boolean {
  return /^\([^)]+\)$/.test(name);
}

export function emptyData(): ModuleData { return { queries: [], actions: [], forms: [], metadata: Object.freeze({}) }; }
export function message(cause: unknown): string { return cause instanceof Error ? cause.message : String(cause); }
