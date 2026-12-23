import type {
  ComponentModuleIR,
  DataProgramIR,
  RenderDependencyManifest,
  RenderManifestFragment,
  ScriptBlockNode,
  ViewBlockNode,
  ViewNode
} from '@vx-foundation/types';
import type { ComponentBindingContext } from '../components/context.js';
import { viewRequiresClientRuntime } from '../components/interaction.js';

export function createRenderManifestFragment(
  module: ComponentModuleIR,
  data: DataProgramIR,
  component: ComponentBindingContext,
  revision: string
): RenderManifestFragment | undefined {
  if (module.contract.kind !== 'component') return undefined;
  const script = module.ast.blocks.find((block): block is ScriptBlockNode => block.kind === 'ScriptBlock');
  const view = module.ast.blocks.find((block): block is ViewBlockNode => block.kind === 'ViewBlock');
  const cache = data.fragmentCache;
  return Object.freeze({
    id: `fragment:${module.id}`,
    moduleId: module.id,
    filePath: module.filePath,
    revision,
    ...(cache ? {
      cache: Object.freeze({
        strategy: cache.strategy,
        scope: cache.scope,
        delivery: cache.delivery,
        freshTimeMs: cache.freshTimeMs,
        staleTimeMs: cache.staleTimeMs,
        staleIfErrorTimeMs: cache.staleIfErrorTimeMs,
        tags: Object.freeze([...cache.tags])
      })
    } : {}),
    queryDependencies: Object.freeze(data.queries.map((query) => Object.freeze({
      id: `query:${module.id}:${query.name}`,
      name: query.name,
      tags: Object.freeze([...query.policy.tags])
    }))),
    componentDependencies: Object.freeze(usedComponentDependencies(view?.children ?? [], component)),
    interactive: isInteractive(script, view, component)
  });
}

export function createRenderDependencyManifest(
  entryId: string,
  fragments: readonly RenderManifestFragment[]
): RenderDependencyManifest {
  return Object.freeze({
    version: 1,
    entryId,
    fragments: Object.freeze([...fragments].sort((left, right) => left.id.localeCompare(right.id)))
  });
}

function isInteractive(
  script: ScriptBlockNode | undefined,
  view: ViewBlockNode | undefined,
  component: ComponentBindingContext
): boolean {
  if (component.components.size > 0) return true;
  if (script?.statements.some((statement) =>
    statement.kind === 'StateDeclaration' ||
    statement.kind === 'FormDeclaration' ||
    statement.kind === 'ModelDeclarationNode' ||
    statement.kind === 'ContextProvideDeclaration' ||
    statement.kind === 'ContextInjectDeclaration' ||
    statement.kind === 'EffectDeclaration' ||
    statement.kind === 'ActionDeclaration' ||
    statement.kind === 'QueryDeclaration' ||
    statement.kind === 'StoreDeclaration' ||
    statement.kind === 'LifecycleDirective'
  )) return true;
  return viewRequiresClientRuntime(view?.children ?? []);
}


function usedComponentDependencies(nodes: readonly ViewNode[], component: ComponentBindingContext): readonly string[] {
  const dependencies = new Set<string>();
  let hasDynamic = false;
  const visit = (items: readonly ViewNode[]): void => {
    for (const node of items) {
      if (node.kind === 'Widget') {
        if (node.tagName === 'Dynamic') hasDynamic = true;
        const imported = component.components.get(node.tagName);
        if (imported) dependencies.add(`fragment:${imported.moduleId}`);
        visit(node.children);
        for (const region of node.contentRegions) visit(region.children);
      } else if (node.kind === 'IfBlock') {
        for (const branch of node.branches) visit(branch.children);
      } else if (node.kind === 'WhenBlock') {
        for (const branch of node.branches) visit(branch.children);
        if (node.fallback) visit(node.fallback);
      } else if (node.kind === 'KeyedCollection') {
        visit(node.children);
        for (const fallback of node.fallbacks) visit(fallback.children);
      }
    }
  };
  visit(nodes);
  if (hasDynamic) for (const imported of component.components.values()) dependencies.add(`fragment:${imported.moduleId}`);
  return Object.freeze([...dependencies].sort());
}
