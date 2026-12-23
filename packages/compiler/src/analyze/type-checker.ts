import type {
  ViewBlockNode,
  ScriptBlockNode,
  ViewNode,
  ExpressionNode,
  WidgetProperty,
} from '@vx-foundation/types';
import type { DiagnosticCollector } from './diagnostics.js';
import type { ReactiveGraph } from './graph-builder.js';
import type { ComponentBindingContext } from '../components/context.js';
import { collectReferencedIdentifiers } from './expression-identifiers.js';
import { WIDGET_REGISTRY } from '../visual/primitives.js';
import { expandInterpolatedExpression } from '../interpolation.js';

const primitivePropsCache = new Map<string, Set<string>>();
const GLOBAL_WIDGET_PROPERTIES = new Set([
  'id', 'role', 'tabIndex', 'ariaLabel', 'ariaLabelledBy', 'ariaDescribedBy', 'ariaControls', 'ariaExpanded',
  'ariaPressed', 'ariaCurrent', 'ariaLive', 'ariaAtomic', 'ariaHidden', 'dataTestId', 'dataIcon'
]);

/** Reads the generated public contract produced from the canonical widget registry. */
function getPrimitiveProps(tagName: string): Set<string> | null {
  const cached = primitivePropsCache.get(tagName);
  if (cached) return cached;

  const definition = Object.hasOwn(WIDGET_REGISTRY, tagName) ? WIDGET_REGISTRY[tagName as keyof typeof WIDGET_REGISTRY] : undefined;
  if (!definition) return null;

  const props = new Set(definition.properties.map((property) => property.name));
  primitivePropsCache.set(tagName, props);
  return props;
}

/**
 * Checks all expressions in the `#view` block against the `#script` graph,
 * and validates that widgets are passed correct properties based on their .vx signatures.
 */
export function checkViewTypes(
  viewBlock: ViewBlockNode,
  graph: ReactiveGraph,
  diagnostics: DiagnosticCollector,
  component?: ComponentBindingContext,
  script?: ScriptBlockNode
) {
  // Start with the root scope containing all declarations from #script
  const rootScope = new Set(graph.nodes.keys());
  for (const name of component?.values.keys() ?? []) rootScope.add(name);
  for (const name of component?.components.keys() ?? []) rootScope.add(name);
  for (const name of component?.externals.keys() ?? []) rootScope.add(name);
  if (component?.module.contract.kind === 'component') rootScope.add('Self');
  // Built-in globals
  const globals = new Set([
    'console', 'Math', 'Date', 'String', 'Number', 'Boolean', 'Object', 'Array', 'JSON', 'Promise', '$event', '$nativeEvent',
    'undefined', 'NaN', 'Infinity', 'globalThis', 'parseInt', 'parseFloat', 'isNaN', 'isFinite',
    'encodeURIComponent', 'decodeURIComponent', 'encodeURI', 'decodeURI', 'structuredClone',
    'BigInt', 'Symbol', 'Map', 'Set', 'WeakMap', 'WeakSet', 'RegExp', 'Error', 'TypeError', 'RangeError', 'Intl', 'URL', 'URLSearchParams'
  ]);

  if (script) {
    for (const stmt of script.statements) {
      if (stmt.kind !== 'ImportDeclaration') continue;
      if (stmt.defaultImport) rootScope.add(stmt.defaultImport);
      for (const spec of stmt.specifiers) rootScope.add(spec.local);
    }
  }

  function checkExpression(expr: ExpressionNode, localScope: Set<string>) {
    const interpolation = expandInterpolatedExpression(expr?.text || '');
    const sources = interpolation.expressions.length > 0 ? interpolation.expressions : [expr?.text || ''];
    const idents = new Set<string>();
    for (const source of sources) {
      for (const ident of collectReferencedIdentifiers(source)) idents.add(ident);
    }
    for (const ident of idents) {
      if (!localScope.has(ident) && !globals.has(ident)) {
        diagnostics.error(
          'VX_UNDECLARED_VARIABLE',
          `Cannot find name '${ident}'. It is not declared in #script nor provided by local context.`,
          expr.span,
          `Declare 'state ${ident}' or 'prop ${ident}' in the #script block.`
        );
      }
    }
  }

  function walkProperty(prop: WidgetProperty, widgetName: string, localScope: Set<string>) {
    // 1. Check expression scope validity
    checkExpression(prop.expression, localScope);

    // External output bindings are intentionally open-ended. They are converted
    // to adapter callback props by the runtime and never enter serialized props.
    if (widgetName === 'External' && prop.kind === 'EventBinding') return;

    // 2. Check if the primitive accepts this property (if it's a known primitive).
    // A name bound to a component is checked against that component's contract instead.
    const acceptedProps = component?.components.has(widgetName) ? null : getPrimitiveProps(widgetName);
    if (acceptedProps) {
      // It's a primitive widget. Verify the property exists.
      // Every ARIA state and `data-*` attribute is valid on any element, so none of them needs a widget to declare it.
      const universalAttribute = /^(?:aria|data)[A-Z][A-Za-z0-9]*$/.test(prop.name);
      if (!acceptedProps.has(prop.name) && !GLOBAL_WIDGET_PROPERTIES.has(prop.name) && !universalAttribute && prop.name !== 'key' && prop.name !== 'ref') {
        // Special case for 'key' or 'ref' if we want them globally, but for now strict checking
        diagnostics.error(
          'VX_UNKNOWN_PROPERTY',
          `Property '${prop.name}' does not exist on primitive widget '${widgetName}'.`,
          prop.span,
          `Check the signature of '${widgetName}.vx' in @vx-foundation/widgets.`
        );
      }
    }
  }

  function walk(node: ViewNode, currentScope: Set<string>) {
    switch (node.kind) {
      case 'Widget': {
        const isExternal = component?.externals.has(node.tagName) === true;
        if (isExternal) {
          diagnostics.error(
            'VX_EXTERNAL_BOUNDARY_REQUIRED',
            `External framework component '${node.tagName}' must be mounted through the External widget.`,
            node.span,
            `Use External { component: ${node.tagName}, props: { ... }, client: "visible" } so VX retains the routing, Visual, hydration, and serialization boundary.`
          );
        }
        if (node.tagName === 'External') {
          const componentProperty = node.properties.find((property) => property.kind === 'PropBinding' && property.name === 'component');
          const externalName = componentProperty?.expression.text.trim();
          const isValidExternal = component
            ? Boolean(externalName && component.externals.has(externalName))
            : Boolean(externalName);
          if (!componentProperty) {
            diagnostics.error('VX_EXTERNAL_COMPONENT_REQUIRED', 'External requires a component imported from a source owned by the enabled external framework adapter.', node.span);
          } else if (!externalName || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(externalName) || !isValidExternal) {
            diagnostics.error(
              'VX_EXTERNAL_COMPONENT_IMPORT',
              `External component expression '${externalName || '<missing>'}' is not a recognized external framework import.`,
              componentProperty.span,
              'Use a static default import from a local source owned by the enabled external framework adapter.'
            );
          }
          const strategy = node.properties.find((property) => property.kind === 'PropBinding' && property.name === 'client');
          const literal = strategy?.expression.text.trim();
          if (literal && /^['"]/u.test(literal)) {
            const value = literal.slice(1, -1);
            if (!['load', 'lazy', 'idle', 'visible', 'interaction', 'none'].includes(value)) {
              diagnostics.error('VX_EXTERNAL_CLIENT_STRATEGY', `Unknown External client strategy '${value}'.`, strategy!.span, 'Use load, lazy, idle, visible, interaction, or none.');
            } else if (value === 'none' && node.properties.some((property) => property.kind === 'EventBinding')) {
              diagnostics.error('VX_EXTERNAL_EVENT_DISABLED', 'External event bindings require a client hydration strategy.', strategy!.span, 'Use load, lazy, idle, visible, or interaction; or remove the event binding.');
            }
          }
        }
        if (node.isCall && node.callArgument && node.tagName !== 'Content') {
          checkExpression(node.callArgument, currentScope);
        }

        for (const prop of node.properties) {
          walkProperty(prop, node.tagName, currentScope);
        }
        for (const binding of node.partBindings) {
          for (const role of binding.roles) {
            for (const argument of role.arguments) checkExpression(argument.expression, currentScope);
          }
        }
        for (const child of node.children) walk(child, currentScope);
        for (const region of node.contentRegions) {
          for (const child of region.children) walk(child, currentScope);
        }
        break;
      }

      case 'IfBlock': {
        for (const branch of node.branches) {
          if (branch.condition) checkExpression(branch.condition, currentScope);
          for (const child of branch.children) walk(child, currentScope);
        }
        if (node.transition) checkExpression(node.transition.expression, currentScope);
        break;
      }

      case 'WhenBlock': {
        checkExpression(node.expression, currentScope);
        for (const branch of node.branches) {
          const branchScope = extendScope(currentScope, branch.pattern.binding, branch.pattern.span, diagnostics);
          for (const child of branch.children) walk(child, branchScope);
        }
        for (const child of node.fallback ?? []) walk(child, currentScope);
        if (node.transition) checkExpression(node.transition.expression, currentScope);
        break;
      }

      case 'KeyedCollection': {
        checkExpression(node.collection, currentScope);
        let itemScope = extendScope(currentScope, node.itemName, node.span, diagnostics);
        itemScope = extendScope(itemScope, node.indexName, node.span, diagnostics);
        checkExpression(node.key, itemScope);
        for (const child of node.children) walk(child, itemScope);
        for (const fallback of node.fallbacks) {
          const fallbackScope = fallback.branch === 'error'
            ? extendScope(currentScope, fallback.binding, fallback.span, diagnostics)
            : currentScope;
          for (const child of fallback.children) walk(child, fallbackScope);
        }
        if (node.transition) checkExpression(node.transition.expression, currentScope);
        break;
      }

      case 'Text':
        break; // Nothing to check
    }
  }

  function extendScope(
    scope: Set<string>,
    name: string | undefined,
    span: ViewNode['span'],
    collector: DiagnosticCollector
  ): Set<string> {
    if (!name) return scope;
    if (scope.has(name)) {
      collector.error(
        'VX_VIEW_SCOPE_COLLISION',
        `View binding '${name}' shadows an existing declaration in the same visual scope.`,
        span,
        'Rename the branch or collection binding to preserve unambiguous source mapping.'
      );
    }
    const next = new Set(scope);
    next.add(name);
    return next;
  }

  for (const child of viewBlock.children) {
    walk(child, rootScope);
  }
}
