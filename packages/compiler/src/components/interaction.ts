import type { ScriptBlockNode, ViewBlockNode, ViewNode, WidgetNode } from '@vx-foundation/types';
import type { ComponentCodegenContext } from './codegen-context.js';

export function isInteractive(
  scriptBlock: ScriptBlockNode | undefined,
  viewBlock: ViewBlockNode | undefined,
  component: ComponentCodegenContext | undefined
): boolean {
  if (component?.imports.some((entry) => entry.moduleKind === 'component')) return true;
  if (scriptBlock?.statements.some((statement) =>
    statement.kind === 'StateDeclaration' || statement.kind === 'FormDeclaration' || statement.kind === 'ModelDeclarationNode' || statement.kind === 'ContextProvideDeclaration' || statement.kind === 'ContextInjectDeclaration' || statement.kind === 'EffectDeclaration' || statement.kind === 'ActionDeclaration' ||
    statement.kind === 'QueryDeclaration' || statement.kind === 'StoreDeclaration' || statement.kind === 'LifecycleDirective'
  )) return true;
  return viewRequiresClientRuntime(viewBlock?.children ?? []);
}

/** Returns true when a view needs browser execution independent of script declarations. */
export function viewRequiresClientRuntime(nodes: readonly ViewNode[]): boolean {
  for (const node of nodes) {
    if (node.kind === 'Widget') {
      if (node.tagName === 'External' && externalClientEnabled(node)) return true;
      // Portal content is never part of the server HTML; only the client runtime can mount it.
      if (node.tagName === 'Portal') return true;
      if (node.properties.some((property) => property.kind === 'EventBinding')) return true;
      if (viewRequiresClientRuntime(node.children)) return true;
      if (node.contentRegions.some((region) => viewRequiresClientRuntime(region.children))) return true;
    } else if (node.kind === 'IfBlock') {
      if (node.branches.some((branch) => viewRequiresClientRuntime(branch.children))) return true;
    } else if (node.kind === 'WhenBlock') {
      if (node.branches.some((branch) => viewRequiresClientRuntime(branch.children))) return true;
      if (node.fallback && viewRequiresClientRuntime(node.fallback)) return true;
    } else if (node.kind === 'KeyedCollection') {
      if (viewRequiresClientRuntime(node.children)) return true;
      if (node.fallbacks.some((fallback) => viewRequiresClientRuntime(fallback.children))) return true;
    }
  }
  return false;
}

function externalClientEnabled(node: WidgetNode): boolean {
  const binding = node.properties.find((property) => property.kind === 'PropBinding' && property.name === 'client');
  if (!binding) return true;
  const source = binding.expression.text.trim();
  return source !== '"none"' && source !== "'none'";
}
