/**
 * Server codegen helpers for imports, server actions, request setup, headless
 * factories, and symbol collection.
 */
import type {
  ComponentContract,
  DataProgramIR,
  QueryPolicyIR,
  ScriptBlockNode,
  ScriptStatement
} from '@vx-foundation/types';
import type { ComponentCodegenContext } from '../components/codegen-context.js';
import { isRuntimeDeclaration } from './component-module.js';
import { bodyContainsAwait, lowerBody, lowerExpression, type JavaScriptBinding } from './javascript.js';
import { emitClientForms } from '../forms/codegen.js';

export interface ServerSymbols {
  plain: Set<string>;
}

export function generateActions(
  scriptBlock: ScriptBlockNode | undefined,
  component: ComponentCodegenContext | undefined,
  schemas: readonly { readonly name: string }[] = []
): string {
  let code = '';
  const schemaNames = new Set(schemas.map((s) => s.name));
  const bindings = createServerBindings(collectServerSymbols(scriptBlock, component));
  bindings.set('invalidateTags', { root: 'invalidateServerTags' });
  bindings.set('invalidate', { root: 'invalidateServerQuery' });
  bindings.set('invalidatePath', { root: 'invalidateServerPath' });
  bindings.set('revalidatePath', { root: 'invalidateServerPath' });
  for (const statement of scriptBlock?.statements ?? []) {
    if (statement.side !== 'server' || statement.kind !== 'ActionDeclaration') continue;
    const parameters = statement.parameters.map((parameter) => parameter.name);
    const statementBindings = new Map(bindings);
    if (statement.streaming) {
      statementBindings.set('$stream', { root: '__vxStream' });
      statementBindings.set('emit', { root: '__vxStream', path: ['emit'] });
      statementBindings.set('emitChunk', { root: '__vxStream', path: ['emit'] });
    }
    const body = lowerBody(statement.body, { bindings: statementBindings, locals: parameters });
    const asyncKeyword = bodyContainsAwait(statement.body) ? 'async ' : '';
    const hasBoundSchema = statement.parameters.some(
      (parameter) => parameter.typeAnnotation && schemaNames.has(parameter.typeAnnotation.text.trim())
    );
    const registerFn = statement.streaming ? 'registerServerStream' : 'registerServerAction';
    const returnKey = statement.streaming ? 'chunkType' : 'returnType';
    const paramList = statement.streaming
      ? `__vxStream${parameters.length ? `, ${parameters.join(', ')}` : ''}`
      : parameters.join(', ');
    if (!hasBoundSchema) {
      const contract = {
        id: `${component?.contract.id ?? 'component'}:${statement.name}`,
        name: statement.name,
        parameters: statement.parameters.map((parameter) => ({
          name: parameter.name,
          ...(parameter.typeAnnotation ? { type: parameter.typeAnnotation.text } : {}),
          optional: parameter.optional ?? false
        })),
        ...(statement.returnType ? { [returnKey]: statement.returnType.text } : {}),
        authorization: 'authenticated',
        csrf: 'required'
      };
      code += `export const ${statement.name} = ${registerFn}(${JSON.stringify(contract)}, ${asyncKeyword}(${paramList}) => {\n`;
      code += `${indent(body, 2)}\n`;
      code += `});\n\n`;
    } else {
      const paramEntries = statement.parameters.map((parameter) => {
        const typeText = parameter.typeAnnotation?.text.trim();
        const base = `{${JSON.stringify('name')}:${JSON.stringify(parameter.name)}${typeText ? `,${JSON.stringify('type')}:${JSON.stringify(parameter.typeAnnotation!.text)}` : ''},${JSON.stringify('optional')}:${JSON.stringify(parameter.optional ?? false)}`;
        return typeText && schemaNames.has(typeText) ? `${base},schema:${typeText}}` : `${base}}`;
      });
      const contractLiteral = `{${JSON.stringify('id')}:${JSON.stringify(`${component?.contract.id ?? 'component'}:${statement.name}`)},${JSON.stringify('name')}:${JSON.stringify(statement.name)},${JSON.stringify('parameters')}:[${paramEntries.join(',')}]${statement.returnType ? `,${JSON.stringify(returnKey)}:${JSON.stringify(statement.returnType.text)}` : ''},${JSON.stringify('authorization')}:"authenticated",${JSON.stringify('csrf')}:"required"}`;
      code += `export const ${statement.name} = ${registerFn}(${contractLiteral}, ${asyncKeyword}(${paramList}) => {\n`;
      code += `${indent(body, 2)}\n`;
      code += `});\n\n`;
    }
  }
  return code;
}

export function generateServerSetup(
  statements: readonly ScriptStatement[],
  data: DataProgramIR,
  symbols: ServerSymbols,
  component: ComponentCodegenContext | undefined,
  headlessFactories: ReadonlyMap<string, string>,
  componentRenderers: ReadonlyMap<string, string>
): string {
  const bindings = createServerBindings(symbols);
  const queryPolicies = new Map(data.queries.map((query) => [query.name, query.policy]));
  let code = `export async function setupServer(props = {}, context, content = {}, parentScope = null, forwarded = {}) {\n`;
  code += `  const __vxCleanup = createCleanupStack(${JSON.stringify(component?.contract.id ?? 'server-component')});\n`;
  code += `  const __vxComponentScope = createComponentScope(parentScope);\n`;
  code += `  __vxCleanup.push(() => disposeComponentScope(__vxComponentScope));\n`;
  code += `  let __vxDisposed = false;\n`;
  code += `  const __vxDispose = () => {\n`;
  code += `    if (__vxDisposed) return;\n`;
  code += `    __vxDisposed = true;\n`;
  code += `    disposeCleanupStack(__vxCleanup);\n`;
  code += `  };\n`;
  code += `  context.onCleanup(__vxDispose);\n`;
  code += `  const __vxPending = [];\n`;
  code += `  const __vxOwner = ${JSON.stringify(component?.contract.id ?? 'component')};\n`;
  if (component?.moduleKind === 'component') code += `  const Self = renderComponent;\n`;

  const headlessInstances = new Map<string, string>();
  let headlessIndex = 0;
  for (const imported of component?.imports ?? []) {
    if (imported.moduleKind !== 'headless' || headlessInstances.has(imported.moduleId)) continue;
    const factory = headlessFactories.get(imported.moduleId);
    if (!factory) continue;
    const instance = `__vxHeadless_${headlessIndex++}`;
    headlessInstances.set(imported.moduleId, instance);
    code += `  const ${instance} = await ${factory}(context);\n`;
    code += `  __vxCleanup.push(() => ${instance}.dispose());\n`;
  }
  for (const imported of component?.imports ?? []) {
    if (imported.moduleKind !== 'headless' || imported.imported === 'default') continue;
    const instance = headlessInstances.get(imported.moduleId);
    if (instance) code += `  const ${imported.local} = ${instance}.exports[${JSON.stringify(imported.imported)}];\n`;
  }

  for (const imported of component?.imports ?? []) {
    if (imported.moduleKind !== 'component' || imported.imported !== 'default') continue;
    const renderer = componentRenderers.get(imported.moduleId);
    if (renderer) code += `  const ${imported.local} = ${renderer};\n`;
  }

  let storeIndex = 0;
  for (const statement of statements) {
    if (!isRuntimeDeclaration(statement)) continue;
    switch (statement.kind) {
      case 'PropDeclaration': {
        const fallback = statement.defaultValue ? lowerExpression(statement.defaultValue.text, { bindings }) : 'undefined';
        code += `  const ${statement.name} = Object.prototype.hasOwnProperty.call(props, ${JSON.stringify(statement.name)}) ? props[${JSON.stringify(statement.name)}] : ${fallback};\n`;
        break;
      }
      case 'ModelDeclarationNode': {
        const fallback = lowerExpression(statement.defaultValue.text, { bindings });
        code += `  const ${statement.name} = Object.prototype.hasOwnProperty.call(props, ${JSON.stringify(statement.name)}) ? props[${JSON.stringify(statement.name)}] : ${fallback};\n`;
        break;
      }
      case 'ContextInjectDeclaration': {
        const lease = `__vxContextLease_${statement.name}`;
        const fallback = statement.fallback ? `() => ${lowerExpression(statement.fallback.text, { bindings })}` : 'undefined';
        code += `  const ${lease} = acquireComponentContext(__vxComponentScope.parent, ${JSON.stringify(statement.name)}, ${fallback}, ${String(!statement.fallback)});\n`;
        code += `  const ${statement.name} = ${lease}.value.value;\n`;
        code += `  __vxCleanup.push(() => ${lease}.release());\n`;
        break;
      }
      case 'ContextProvideDeclaration':
        code += `  provideComponentContext(__vxComponentScope, ${JSON.stringify(statement.name)}, ${lowerExpression(statement.expression.text, { bindings })});\n`;
        break;
      case 'ConstDeclaration':
        code += `  const ${statement.name} = ${lowerExpression(statement.initializer.text, { bindings })};\n`;
        break;
      case 'StateDeclaration':
        code += `  let ${statement.name} = ${lowerExpression(statement.initializer.text, { bindings })};\n`;
        break;
      case 'DeriveDeclaration':
        code += `  const ${statement.name} = ${lowerExpression(statement.expression.text, { bindings })};\n`;
        break;
      case 'FormDeclaration': {
        code += emitClientForms(data.forms.filter((form) => form.name === statement.name), bindings, '  ', component?.contract.id ?? 'component', 'context.formStates');
        break;
      }
      case 'QueryDeclaration': {
        const trimmedSource = statement.source.text.trim();
        const isStringRoute = /^(['"]).*\1$/.test(trimmedSource);
        const source = lowerExpression(statement.source.text, { bindings });
        const inputs = statement.arguments.map((argument) => `${JSON.stringify(argument.name)}: ${lowerExpression(argument.expression.text, { bindings })}`).join(', ');
        const queryPolicy = queryPolicies.get(statement.name);
        const policy = emitQueryPolicy(queryPolicy);
        const enabled = queryPolicy?.enabled ? `, enabled: () => ${lowerExpression(queryPolicy.enabled.text, { bindings })}` : '';
        const tags = queryPolicy?.tags.length ? `, tags: ${JSON.stringify(queryPolicy.tags)}` : '';
        const sourceExpr = isStringRoute
          ? `async (__vxInput, __vxQuery) => { const __vxUrl = new URL(${source}, context.requestURL ?? 'http://vx.local'); if (__vxInput && typeof __vxInput === 'object') { for (const [__vxK, __vxV] of Object.entries(__vxInput)) { if (__vxV !== undefined && __vxV !== null) __vxUrl.searchParams.set(__vxK, String(__vxV)); } } const __vxReqScope = optionalServerRequest(); const __vxHeaders = new Headers({ accept: 'application/json' }); if (__vxReqScope?.request) { for (const __vxH of ['authorization', 'cookie', 'x-api-key', 'x-tenant-id', 'traceparent', 'origin']) { const __vxVal = __vxReqScope.request.headers.get(__vxH); if (__vxVal) __vxHeaders.set(__vxH, __vxVal); } } const __vxDispatch = __vxReqScope?.locals && typeof __vxReqScope.locals.__vxDispatchRequest === 'function' ? __vxReqScope.locals.__vxDispatchRequest : globalThis.fetch; const __vxRes = await __vxDispatch(new Request(__vxUrl, { method: 'GET', headers: __vxHeaders, signal: __vxQuery?.signal })); if (!__vxRes.ok) throw new Error(\`VX query ${statement.name} failed with HTTP \${__vxRes.status}\`); return __vxRes.json(); }`
          : `(__vxInput, __vxQuery) => (${source})(__vxInput, __vxQuery)`;
        code += `  const ${statement.name} = context.query({ name: ${JSON.stringify(statement.name)}, source: ${sourceExpr}, input: () => ({ ${inputs} }), policy: ${policy}${enabled}${tags} }, { ${inputs} });\n`;
        code += `  if (${statement.name}.pending) __vxPending.push(${statement.name}.pending.catch(() => undefined));\n`;
        break;
      }
      case 'StoreDeclaration': {
        const lease = `__vxStoreLease_${storeIndex++}`;
        code += `  const ${lease} = acquireStore(context.runtime.stores, ${JSON.stringify(statement.from)}, ${JSON.stringify(statement.lifetime)}, __vxOwner);\n`;
        code += `  const ${statement.name} = ${lease}.value;\n`;
        code += `  __vxCleanup.push(() => ${lease}.release());\n`;
        break;
      }
      case 'ActionDeclaration':
        if (statement.streaming) {
          code += `  const ${statement.name} = Object.assign((...args) => { throw new Error('Server stream ${statement.name} cannot execute during SSR rendering.'); }, { status: 'idle', streaming: false, running: false, chunks: Object.freeze([]), latest: undefined, data: undefined, error: undefined, abort() {}, cancel() {}, reset() {} });\n`;
        } else if (statement.side === 'server') {
          code += `  const ${statement.name} = (...args) => { throw new Error('Server action ${statement.name} cannot execute during SSR rendering.'); };\n`;
        } else {
          code += `  const ${statement.name} = () => undefined;\n`;
        }
        break;
      case 'ImportDeclaration':
      case 'OutputDeclaration':
      case 'ContentDeclaration':
      case 'VisualPartDeclaration':
      case 'GenericDeclaration':
      case 'SchemaDeclaration':
      case 'ForwardDeclaration':
      case 'CacheDeclaration':
      case 'EffectDeclaration':
      case 'LifecycleDirective':
        break;
    }
  }
  code += `  if (context.streaming === 'blocking' && __vxPending.length > 0) await Promise.all(__vxPending);\n`;
  const exports = [...symbols.plain].join(', ');
  code += `  return { ${exports}${exports ? ', ' : ''}__vxCleanup, __vxDispose, __vxPending, __vxRuntime: context.runtime, __vxContent: content, __vxComponentScope, __vxForwarded: forwarded };\n`;
  code += `}\n\n`;
  return code;
}

export function generateServerHeadlessFactory(contract: ComponentContract): string {
  const exports = contract.exports.map((item) => `${JSON.stringify(item.name)}: ctx[${JSON.stringify(item.name)}]`).join(', ');
  return `export async function createServerHeadlessModule(context) {\n  const ctx = await setupServer({}, context, {});\n  return { exports: Object.freeze({ ${exports} }), dispose() { ctx.__vxDispose(); } };\n}\n`;
}

export function collectServerSymbols(scriptBlock: ScriptBlockNode | undefined, component: ComponentCodegenContext | undefined): ServerSymbols {
  const plain = new Set<string>();
  if (component?.moduleKind === 'component') plain.add('Self');
  for (const statement of scriptBlock?.statements ?? []) if (statement.name && isRuntimeDeclaration(statement)) plain.add(statement.name);
  for (const imported of component?.imports ?? []) {
    if (imported.moduleKind === 'component' && imported.imported === 'default') plain.add(imported.local);
    else if (imported.moduleKind === 'headless' && imported.imported !== 'default') plain.add(imported.local);
  }
  return { plain };
}

export function createServerBindings(symbols: ServerSymbols): Map<string, JavaScriptBinding> {
  return new Map([...symbols.plain].map((name) => [name, { root: name }]));
}

function emitQueryPolicy(policy: QueryPolicyIR | undefined): string {
  if (!policy) return '{}';
  const { enabled: _enabled, tags: _tags, ...runtimePolicy } = policy;
  return JSON.stringify(runtimePolicy);
}

function indent(source: string, spaces: number): string {
  if (!source.trim()) return `${' '.repeat(spaces)}// empty`;
  const prefix = ' '.repeat(spaces);
  return source.split('\n').map((line) => `${prefix}${line}`).join('\n');
}
