import type {
  ComponentModuleIR,
  DataProgramIR,
  RenderDependencyManifest,
  RenderManifestFragment,
  ScriptBlockNode,
  ViewBlockNode,
  WidgetNode,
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

const ICON_PROPERTIES: ReadonlySet<string> = new Set(['dataIcon', 'iconLeft', 'iconRight']);

/**
 * Optional packages a view needs without importing them. The framework does not install icon data:
 * a widget given an icon by name (`iconLeft`, `iconRight`, `dataIcon`) needs `@vx-foundation/icons`.
 * The `Icon` component is imported from that package by the file itself, so its absence is already
 * an unresolved import.
 */
export function requiredOptionalPackages(module: ComponentModuleIR): readonly string[] {
  let icons = false;
  eachWidget(module, (node) => { icons ||= node.properties.some((property) => property.kind === 'PropBinding' && ICON_PROPERTIES.has(property.name)); });
  return icons ? Object.freeze(['@vx-foundation/icons']) : Object.freeze([]);
}

/**
 * The icon names a view writes as text: `iconLeft: "bars"`, `Icon { name: "house" }`, and each
 * branch of `open ? "xmark" : "bars"`. A build puts exactly these icons into the application, so a
 * page does not download an icon set to show them. A name that only exists at run time (a property,
 * a value from data) is not listed here; the browser loads its set on demand.
 */
export function staticIconNames(module: ComponentModuleIR): readonly string[] {
  const iconComponents = new Set(module.imports.filter((item) => item.source === '@vx-foundation/icons').flatMap((item) => item.bindings.map((binding) => binding.local)));
  const names = new Set<string>();
  eachWidget(module, (node) => {
    for (const property of node.properties) {
      if (property.kind !== 'PropBinding') continue;
      if (!ICON_PROPERTIES.has(property.name) && !(property.name === 'name' && iconComponents.has(node.tagName))) continue;
      for (const literal of property.expression.text.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/gu)) {
        const name = literal[1] ?? literal[2] ?? '';
        if (/^[A-Za-z0-9][A-Za-z0-9:_-]*$/u.test(name)) names.add(name);
      }
    }
  });
  return Object.freeze([...names].sort());
}

function eachWidget(module: ComponentModuleIR, visitWidget: (node: WidgetNode) => void): void {
  const view = module.ast.blocks.find((block): block is ViewBlockNode => block.kind === 'ViewBlock');
  const visit = (items: readonly ViewNode[]): void => {
    for (const node of items) {
      if (node.kind === 'Widget') {
        visitWidget(node);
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
  visit(view?.children ?? []);
}
