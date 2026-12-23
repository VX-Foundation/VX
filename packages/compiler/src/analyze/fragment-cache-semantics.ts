import type { ComponentModuleIR, DataProgramIR, ScriptBlockNode, SourceSpan, ViewBlockNode, ViewNode } from '@vx-foundation/types';
import type { ComponentBindingContext } from '../components/context.js';
import type { DiagnosticCollector } from './diagnostics.js';

/**
 * Keeps fragment caching conservative: every cache key is derived from module id,
 * props/forwarded attributes and an explicit partition. Nested components are
 * supported, but request/tree-owned state that cannot be represented by that key
 * remains a compile-time error anywhere below the cached boundary.
 */
export function validateFragmentCacheSemantics(
  script: ScriptBlockNode | undefined,
  data: DataProgramIR,
  component: ComponentBindingContext | undefined,
  diagnostics: DiagnosticCollector
): void {
  const policy = data.fragmentCache;
  if (!policy) return;

  const module = component?.module;
  if (module && module.contract.kind !== 'component') {
    diagnostics.error(
      'VX_RENDER_FRAGMENT_COMPONENT_ONLY',
      `Render fragment caching is only available to component modules, not '${module.contract.kind}' modules.`,
      policy.span,
      'Move the cache fragment declaration to a rendered component.'
    );
  }

  if (module?.contract.content.length) {
    diagnostics.error(
      'VX_RENDER_FRAGMENT_CONTENT_KEY_UNSAFE',
      'A cached fragment cannot currently accept content regions because parent-provided content is not part of the fragment cache key.',
      policy.span,
      'Move the cache boundary below the content outlet, or cache a component with props-only inputs.'
    );
  }

  validateUnsafeStatements(script, module?.filePath ?? 'component', false, policy.span, diagnostics);

  if (component && module) {
    const view = module.ast.blocks.find((block): block is ViewBlockNode => block.kind === 'ViewBlock');
    const visited = new Set<string>([module.id]);
    validateNestedModules(component, usedComponentIds(view?.children ?? [], component), visited, policy.span, diagnostics);
  }

  if (policy.scope === 'private' && !(script?.statements.some((statement) => statement.kind === 'PropDeclaration') ?? false)) {
    diagnostics.warning(
      'VX_RENDER_FRAGMENT_PRIVATE_WITHOUT_INPUTS',
      'This private fragment has no declared props; its cache key will vary only by session.',
      policy.span,
      'This is valid, but verify that session scope is the intended cache cardinality.'
    );
  }
}

function validateNestedModules(
  component: ComponentBindingContext,
  moduleIds: ReadonlySet<string>,
  visited: Set<string>,
  boundarySpan: SourceSpan,
  diagnostics: DiagnosticCollector
): void {
  for (const moduleId of moduleIds) {
    if (visited.has(moduleId)) continue;
    visited.add(moduleId);
    const module = component.project.modules.get(moduleId);
    if (!module || module.contract.kind !== 'component') continue;
    const script = module.ast.blocks.find((block): block is ScriptBlockNode => block.kind === 'ScriptBlock');
    validateUnsafeStatements(script, module.filePath, true, boundarySpan, diagnostics);
    const view = module.ast.blocks.find((block): block is ViewBlockNode => block.kind === 'ViewBlock');
    const nested = new Set<string>();
    for (const importedId of usedImportedComponentIds(module, view?.children ?? [])) nested.add(importedId);
    validateNestedModules(component, nested, visited, boundarySpan, diagnostics);
  }
}

function validateUnsafeStatements(
  script: ScriptBlockNode | undefined,
  owner: string,
  nested: boolean,
  boundarySpan: SourceSpan,
  diagnostics: DiagnosticCollector
): void {
  for (const statement of script?.statements ?? []) {
    if (statement.kind === 'ContextInjectDeclaration' || statement.kind === 'ContextProvideDeclaration') {
      diagnostics.error(
        nested ? 'VX_RENDER_FRAGMENT_NESTED_CONTEXT_KEY_UNSAFE' : 'VX_RENDER_FRAGMENT_CONTEXT_KEY_UNSAFE',
        nested
          ? `Cached fragment output crosses nested component '${owner}', which uses component context '${statement.name}' that is not part of the parent cache key.`
          : `Cached fragment output cannot depend on component context '${statement.name}' until the context value is explicitly partitioned into the cache key.`,
        nested ? boundarySpan : statement.span,
        'Pass the value as a prop, partition it explicitly, or move the cache boundary below the context dependency.'
      );
    }
    if (statement.kind === 'StoreDeclaration') {
      diagnostics.error(
        nested ? 'VX_RENDER_FRAGMENT_NESTED_STORE_KEY_UNSAFE' : 'VX_RENDER_FRAGMENT_STORE_KEY_UNSAFE',
        nested
          ? `Cached fragment output crosses nested component '${owner}', which reads store '${statement.name}' outside the parent cache key.`
          : `Cached fragment output cannot depend on store '${statement.name}' because store state is not part of the fragment cache key.`,
        nested ? boundarySpan : statement.span,
        'Pass the required value as a prop or keep this subtree dynamic.'
      );
    }
    if (statement.kind === 'FormDeclaration') {
      diagnostics.error(
        nested ? 'VX_RENDER_FRAGMENT_NESTED_FORM_UNSAFE' : 'VX_RENDER_FRAGMENT_FORM_UNSAFE',
        nested
          ? `Cached fragment output crosses nested component '${owner}', which contains a VX form with request-bound security state.`
          : 'A cached fragment cannot contain a VX form because the rendered HTML may carry request-bound CSRF state.',
        nested ? boundarySpan : statement.span,
        'Move the form outside the cached fragment.'
      );
    }
  }
}

function usedComponentIds(nodes: readonly ViewNode[], component: ComponentBindingContext): Set<string> {
  const ids = new Set<string>();
  let dynamic = false;
  walkView(nodes, (node) => {
    if (node.kind !== 'Widget') return;
    if (node.tagName === 'Dynamic') dynamic = true;
    const imported = component.components.get(node.tagName);
    if (imported) ids.add(imported.moduleId);
  });
  if (dynamic) for (const imported of component.components.values()) ids.add(imported.moduleId);
  return ids;
}

function usedImportedComponentIds(module: ComponentModuleIR, nodes: readonly ViewNode[]): Set<string> {
  const byLocal = new Map<string, string>();
  for (const imported of module.imports) {
    if (imported.moduleKind !== 'component') continue;
    for (const binding of imported.bindings) if (binding.imported === 'default') byLocal.set(binding.local, imported.moduleId);
  }
  const ids = new Set<string>();
  let dynamic = false;
  walkView(nodes, (node) => {
    if (node.kind !== 'Widget') return;
    if (node.tagName === 'Dynamic') dynamic = true;
    const id = byLocal.get(node.tagName);
    if (id) ids.add(id);
  });
  if (dynamic) for (const id of byLocal.values()) ids.add(id);
  return ids;
}

function walkView(nodes: readonly ViewNode[], visit: (node: ViewNode) => void): void {
  for (const node of nodes) {
    visit(node);
    if (node.kind === 'Widget') {
      walkView(node.children, visit);
      for (const region of node.contentRegions) walkView(region.children, visit);
    } else if (node.kind === 'IfBlock') {
      for (const branch of node.branches) walkView(branch.children, visit);
    } else if (node.kind === 'WhenBlock') {
      for (const branch of node.branches) walkView(branch.children, visit);
      if (node.fallback) walkView(node.fallback, visit);
    } else if (node.kind === 'KeyedCollection') {
      walkView(node.children, visit);
      for (const fallback of node.fallbacks) walkView(fallback.children, visit);
    }
  }
}
