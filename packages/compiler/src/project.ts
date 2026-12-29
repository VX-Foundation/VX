import type {
  ComponentArtifact,
  ComponentCompileMetrics,
  ComponentProjectBuild,
  ComponentProjectIR,
  RenderManifestFragment,
  Diagnostic,
  SourceSpan,
  VisualDesignSystem,
  ExternalComponentDescriptor,
  ComponentContract
} from '@vx-foundation/types';

import { analyze } from './index.js';
import { lower, UnsupportedLoweringError } from './codegen/index.js';
import type { ComponentCodegenContext, ComponentCodegenImport } from './components/codegen-context.js';
import { createComponentBindingContext } from './components/context.js';
import { resolveComponentProject } from './components/resolver.js';
import type { ResolveComponentProjectOptions } from './components/resolver.js';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { createRenderDependencyManifest, createRenderManifestFragment, requiredOptionalPackages, staticIconNames } from './render/manifest.js';
export { loadTSConfigPathAliases, resolveTypeScriptPathAlias } from './typecheck/tsconfig-loader.js';
export { clearTSProgramCache } from './typecheck/ts-program-cache.js';
export { createComponentSourceCache } from './components/resolver.js';
export type { ComponentSourceCache } from './components/resolver.js';
export type { TypeScriptPathAlias } from './typecheck/tsconfig-loader.js';
export type { ExternalFrameworkDiagnosticHint } from './components/external-source-contract.js';

export interface CompileComponentProjectOptions extends ResolveComponentProjectOptions {
  failFast?: boolean;
  designSystem?: VisualDesignSystem;
  tsCheck?: boolean;
  /**
   * File paths, with forward slashes, of modules that an earlier compilation of the same run already compiled without errors.
   * Such a module is not compiled again, and every module compiled cleanly here is added to the set.
   * Meant for checking many entries that share components; the returned artifacts then hold only the
   * modules compiled by this call, so do not use it when the artifacts are what you need.
   */
  checkedModules?: Set<string>;
  /**
   * `false` validates and type-checks every module without generating code: the returned artifacts are empty.
   * For commands that only report problems.
   */
  emit?: boolean;
  /** Dev server only: components report their local state, so a hot update keeps it. Never set it for a production build. */
  hot?: boolean;
}

/**
 * Compiles a canonical VX component graph into isolated ESM artifacts.
 * Resolution and validation always complete before executable code is emitted.
 */
export function compileComponentProject(
  entryPath: string,
  options: CompileComponentProjectOptions
): ComponentProjectBuild {
  const startedAt = Date.now();
  const resolved = resolveComponentProject(entryPath, options);
  const diagnostics = [...resolved.diagnostics];
  const artifacts = new Map<string, ComponentArtifact>();
  const renderFragments: RenderManifestFragment[] = [];
  const revisionCache = new Map<string, string>();
  const project = resolved.project;
  const available = new Set<string>();
  if (!project || hasErrors(diagnostics)) {
    return { entryId: project?.entryId ?? '', artifacts, diagnostics, metrics: compileMetrics(project, artifacts, revisionCache, startedAt) };
  }

  for (const moduleId of project.order) {
    const module = project.modules.get(moduleId);
    if (!module) continue;

    const unavailableDependency = module.imports.find((imported) => !imported.external && !available.has(imported.moduleId));
    if (unavailableDependency) {
      diagnostics.push({
        code: 'VX_COMPONENT_DEPENDENCY_NOT_EMITTED',
        severity: 'error',
        message: `Module '${module.filePath}' depends on '${unavailableDependency.resolvedPath}', which failed validation or lowering.`,
        span: unavailableDependency.span
      });
      if (options.failFast) break;
      continue;
    }

    if (options.checkedModules?.has(module.filePath.replace(/\\/g, '/')) && moduleId !== project.entryId) {
      available.add(moduleId);
      continue;
    }

    // Access is decided per route. An `@auth` block in an imported module would read as protection and enforce nothing.
    const strayAuth = moduleId === project.entryId ? undefined : module.ast.blocks
      .flatMap((block) => block.kind === 'ScriptBlock' ? block.statements : [])
      .find((statement) => statement.kind === 'LifecycleDirective' && statement.name === 'auth');
    if (strayAuth) {
      diagnostics.push({
        code: 'VX_AUTH_OUTSIDE_ROUTE',
        severity: 'error',
        message: `'@auth' in '${module.filePath}' has no effect: only a page or layout can restrict access.`,
        span: strayAuth.span,
        suggestion: "Move '@auth' to the page or layout that renders this component."
      });
      if (options.failFast) break;
      continue;
    }

    const bindingContext = createComponentBindingContext(module, project);
    const result = analyze(module.ast, { 
      component: bindingContext, 
      tsCheck: options.tsCheck ?? true,
      rootDir: project.rootDir,
      ...(options.designSystem ? { designSystem: options.designSystem } : {})
    });
    diagnostics.push(...result.diagnostics);
    if (hasErrors(result.diagnostics)) {
      if (options.failFast) break;
      continue;
    }

    if (options.emit === false) {
      available.add(moduleId);
      options.checkedModules?.add(module.filePath.replace(/\\/g, '/'));
      continue;
    }

    const codegenContext = createCodegenContext(project, moduleId, revisionCache);
    if (options.hot) codegenContext.hot = true;
    try {
      const lowered = lower(module.ast, result.graph, result.visual, result.data, { component: codegenContext });
      const render = createRenderManifestFragment(module, result.data, bindingContext, codegenContext.revision ?? module.id);
      if (render) renderFragments.push(render);
      const optionalPackages = requiredOptionalPackages(module);
      const iconNames = staticIconNames(module);
      available.add(moduleId);
      options.checkedModules?.add(module.filePath.replace(/\\/g, '/'));
      artifacts.set(moduleId, {
        id: moduleId,
        filePath: module.filePath,
        outputFileName: moduleFileName(moduleId),
        clientCode: lowered.clientCode,
        serverCode: lowered.serverCode,
        source: module.source,
        cssText: result.visual?.cssText ?? '',
        viewSourceMap: lowered.viewSourceMap,
        contract: module.contract,
        ...((module.imports.some((item) => item.external)) ? { externalImports: Object.freeze(module.imports.flatMap((item) => item.external ? [item.external] : [])) } : {}),
        ...(render ? { render } : {}),
        ...(optionalPackages.length > 0 ? { optionalPackages } : {}),
        ...(iconNames.length > 0 ? { iconNames } : {})
      });
    } catch (cause) {
      diagnostics.push(loweringDiagnostic(cause, module.ast.span));
      if (options.failFast) break;
    }
  }

  return {
    entryId: project.entryId,
    artifacts,
    diagnostics,
    renderManifest: createRenderDependencyManifest(project.entryId, renderFragments),
    metrics: compileMetrics(project, artifacts, revisionCache, startedAt)
  };
}

function compileMetrics(
  project: ComponentProjectIR | undefined,
  artifacts: Map<string, ComponentArtifact>,
  revisions: Map<string, string>,
  startedAt: number
): ComponentCompileMetrics {
  const moduleCount = project?.modules.size ?? 0;
  const dependencyEdges = project ? [...project.modules.values()].reduce((total, module) => total + module.imports.length, 0) : 0;
  return Object.freeze({
    totalMs: Math.max(0, Date.now() - startedAt),
    moduleCount,
    compiledModules: artifacts.size,
    dependencyEdges,
    revisions: Object.freeze(Object.fromEntries([...revisions.entries()].sort(([left], [right]) => left.localeCompare(right))))
  });
}

function createCodegenContext(project: ComponentProjectIR, moduleId: string, revisions: Map<string, string>): ComponentCodegenContext {
  const module = project.modules.get(moduleId);
  if (!module) throw new Error(`VX project graph is missing module '${moduleId}'.`);
  const imports: ComponentCodegenImport[] = [];
  // The bundler resolves an absolute path the same way on every platform; the module is bundled into the server output.
  const serverModules = (module.serverImports ?? []).map((imported) => ({
    specifier: imported.resolvedPath.replace(/\\/g, '/'),
    ...(imported.defaultImport ? { defaultImport: imported.defaultImport } : {}),
    bindings: imported.bindings
  }));

  for (const imported of module.imports) {
    if (imported.external) {
      for (const binding of imported.bindings) {
        imports.push({
          local: binding.local,
          imported: binding.imported,
          moduleId: imported.moduleId,
          specifier: `virtual:vx-external/${encodeURIComponent(imported.moduleId)}`,
          moduleKind: 'interop',
          contract: externalContract(imported.external),
          external: imported.external
        });
      }
      continue;
    }
    const target = project.modules.get(imported.moduleId);
    if (!target) throw new Error(`VX project graph is missing imported module '${imported.moduleId}'.`);
    const specifier = `./${moduleFileName(target.id)}`;
    for (const binding of imported.bindings) {
      const exported = binding.imported === 'default'
        ? undefined
        : target.contract.exports.find((item) => item.name === binding.imported);
      imports.push({
        local: binding.local,
        imported: binding.imported,
        moduleId: imported.moduleId,
        specifier,
        moduleKind: target.contract.kind,
        contract: target.contract,
        ...(exported ? { exported } : {})
      });
    }
  }

  return { contract: module.contract, moduleKind: module.contract.kind, imports, ...(serverModules.length > 0 ? { serverModules } : {}), revision: moduleRevision(project, moduleId, revisions) };
}

function moduleRevision(project: ComponentProjectIR, moduleId: string, revisions: Map<string, string>, visiting = new Set<string>()): string {
  const cached = revisions.get(moduleId);
  if (cached) return cached;
  if (visiting.has(moduleId)) throw new Error(`VX component revision graph contains a cycle at '${moduleId}'.`);
  const module = project.modules.get(moduleId);
  if (!module) throw new Error(`VX project graph is missing module '${moduleId}'.`);
  visiting.add(moduleId);
  try {
    const dependencies = [...module.imports]
      .sort((left, right) => left.moduleId.localeCompare(right.moduleId))
      .map((imported) => imported.external ? `${imported.moduleId}:${externalRevision(imported.external)}` : `${imported.moduleId}:${moduleRevision(project, imported.moduleId, revisions, visiting)}`);
    const revision = createHash('sha256').update(`${module.source}\n--vx-dependencies--\n${dependencies.join('\n')}`).digest('hex').slice(0, 24);
    revisions.set(moduleId, revision);
    return revision;
  } finally {
    visiting.delete(moduleId);
  }
}


function externalRevision(descriptor: ExternalComponentDescriptor): string {
  const source = readFileSync(descriptor.resolvedPath);
  return createHash('sha256')
    .update(descriptor.framework)
    .update('\0')
    .update(descriptor.resolvedPath)
    .update('\0')
    .update(source)
    .digest('hex')
    .slice(0, 24);
}

function externalContract(descriptor: ExternalComponentDescriptor): ComponentContract {
  return Object.freeze({
    id: descriptor.id,
    name: basename(descriptor.source, extname(descriptor.source)) || 'ExternalComponent',
    filePath: descriptor.resolvedPath,
    kind: 'interop',
    generics: [], props: [], outputs: [], content: [], parts: [],
    forwarding: { attributes: false, events: false, class: false, style: false },
    exports: [], visualExports: []
  });
}

function moduleFileName(moduleId: string): string {
  const safe = moduleId.replace(/[^A-Za-z0-9._-]/g, '-');
  return `${safe}.js`;
}

function hasErrors(diagnostics: readonly Diagnostic[]): boolean {
  return diagnostics.some((diagnostic) => diagnostic.severity === 'error');
}

function loweringDiagnostic(cause: unknown, fallbackSpan: SourceSpan): Diagnostic {
  if (cause instanceof UnsupportedLoweringError) {
    return { code: cause.code, severity: 'error', message: cause.message, span: cause.span };
  }
  const message = cause instanceof Error ? cause.message : String(cause);
  return {
    code: 'VX_COMPONENT_LOWERING_FAILURE',
    severity: 'error',
    message: `Component lowering failed: ${message}`,
    span: fallbackSpan
  };
}
