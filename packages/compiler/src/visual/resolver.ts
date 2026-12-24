import type {
  ExpressionNode,
  SourceSpan,
  ViewBlockNode,
  ViewNode,
  VisualDesignSystem,
  VisualKeyframeStepNode,
  VisualPseudoBlockNode,
  VisualSelectorBlockNode,
  VisualProgramIR,
  VisualResolvedCondition,
  VisualResolvedNode,
  VisualResolvedPartBinding,
  VisualResolvedProperty,
  VisualResolvedRole,
  VisualResolvedState,
  VisualRoleCategory,
  VisualRoleDeclarationNode,
  VisualRolePropertyNode,
  VisualRoleUseNode
} from '@vx-foundation/types';
import { hashContent } from '@vx-foundation/shared';
import type { DiagnosticCollector } from '../analyze/diagnostics.js';
import type { ReactiveGraph } from '../analyze/graph-builder.js';
import { collectReferencedIdentifiers } from '../analyze/expression-identifiers.js';
import { getBuiltinRole, STRUCTURAL_ROLE_NAMES } from './catalog.js';
import { resolveCondition } from './resolver-media.js';
import { isSupportedVisualProperty, visualPropertyToCss, UNSAFE_VALUE_SENTINEL } from './properties.js';
import { inspectVisualAssetReference, inspectVisualThemeToken } from './token-contract.js';
import { collectKeyframeBlocks, emitPseudoRules, emitSelectorRules, emitThemeCss, emitVisualCss, registerKeyframes, resetKeyframesForScope } from './resolver-css.js';
import { emitPrimitiveWidgetCss } from './primitive-styles.js';

interface RoleMaterial {
  name: string;
  category: VisualRoleCategory;
  properties: VisualRolePropertyNode[];
  states: Array<{
    condition: VisualResolvedCondition;
    properties: VisualRolePropertyNode[];
  }>;
  sources: string[];
  extraCss: string[];
  argumentMap: Record<string, string>;
  keyframes?: VisualKeyframeStepNode[];
  pseudos?: VisualPseudoBlockNode[];
  selectors?: VisualSelectorBlockNode[];
  rawCss?: string;
}

export function resolveVisualProgram(
  view: ViewBlockNode,
  graph: ReactiveGraph,
  diagnostics: DiagnosticCollector,
  designSystem?: VisualDesignSystem,
  importedVisualRoles?: Map<string, VisualRoleDeclarationNode>
): VisualProgramIR {
  const scopeId = `vx-${hashContent(`${view.span.filePath}:${view.span.start.offset}:${view.span.end.offset}`, 10)}`;
  resetKeyframesForScope(scopeId);
  const localRoles = new Map(view.roles.map((role) => [role.name, role]));

  // Validate duplicate exports within a visual module
  const exportedNames = new Set<string>();
  for (const role of view.roles) {
    if (!role.exported) continue;
    if (exportedNames.has(role.name)) {
      diagnostics.error(
        'VX_VISUAL_DUPLICATE_EXPORT',
        `Role '@${role.name}' is exported more than once in this visual module.`,
        role.span,
        'Each role name must be unique within a visual module.'
      );
    }
    exportedNames.add(role.name);
  }

  const roles = { local: localRoles, imported: importedVisualRoles };
  validateCompositions(localRoles, diagnostics, designSystem, importedVisualRoles);

  const nodes: VisualResolvedNode[] = [];
  let nodeIndex = 0;

  const walk = (node: ViewNode): void => {
    if (node.kind === 'Widget') {
      const structuralUse = node.roles.find((role) => STRUCTURAL_ROLE_NAMES.has(role.name));
      const semanticUse = node.roles.find((role) => !STRUCTURAL_ROLE_NAMES.has(role.name));
      const className = `${scopeId}-${nodeIndex++}`;
      const parts: VisualResolvedPartBinding[] = node.partBindings.map((binding) => {
        const partStructuralUse = binding.roles.find((role) => STRUCTURAL_ROLE_NAMES.has(role.name));
        const partSemanticUse = binding.roles.find((role) => !STRUCTURAL_ROLE_NAMES.has(role.name));
        const partClassName = `${scopeId}-${nodeIndex++}-part-${binding.name}`;
        return {
          name: binding.name,
          ...(partStructuralUse ? { structural: resolveUse(partStructuralUse, 'structural', roles, graph, diagnostics, designSystem, scopeId) } : {}),
          ...(partSemanticUse ? { semantic: resolveUse(partSemanticUse, 'semantic', roles, graph, diagnostics, designSystem, scopeId) } : {}),
          classNames: binding.roles.length > 0 ? [partClassName] : []
        };
      });
      const classProp = node.properties.find((prop) => prop.kind === 'PropBinding' && (prop.name === 'class' || prop.name === 'className'));
      let customClasses: string[] = [];
      if (classProp && classProp.kind === 'PropBinding') {
        const text = classProp.expression.text.trim();
        if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
          customClasses = text.slice(1, -1).split(/\s+/).filter(Boolean);
        } else {
          const stringLiterals = text.match(/["']([^"']+)["']/g);
          if (stringLiterals) {
            for (const literal of stringLiterals) {
              customClasses.push(...literal.slice(1, -1).split(/\s+/).filter(Boolean));
            }
          }
        }
      }
      const resolved: VisualResolvedNode = {
        id: className,
        widget: node,
        ...(structuralUse ? { structural: resolveUse(structuralUse, 'structural', roles, graph, diagnostics, designSystem, scopeId) } : {}),
        ...(semanticUse ? { semantic: resolveUse(semanticUse, 'semantic', roles, graph, diagnostics, designSystem, scopeId) } : {}),
        classNames: node.roles.length > 0 ? [className, ...customClasses] : [...customClasses],
        parts
      };
      nodes.push(resolved);
      node.children.forEach(walk);
      node.contentRegions.forEach((region) => region.children.forEach(walk));
      return;
    }
    if (node.kind === 'IfBlock') node.branches.forEach((branch) => branch.children.forEach(walk));
    if (node.kind === 'WhenBlock') {
      node.branches.forEach((branch) => branch.children.forEach(walk));
      node.fallback?.forEach(walk);
    }
    if (node.kind === 'KeyedCollection') {
      node.children.forEach(walk);
      node.fallbacks.forEach((branch) => branch.children.forEach(walk));
    }
  };
  view.children.forEach(walk);

  const cssText = [emitThemeCss(designSystem), emitPrimitiveWidgetCss(nodes), emitVisualCss(scopeId, nodes, diagnostics)].filter(Boolean).join('\n');
  const keyframeBlocks = collectKeyframeBlocks(scopeId, nodes);
  const roleNames = Array.from(new Set(nodes.flatMap((node) => [
    node.structural?.name,
    node.semantic?.name,
    ...node.parts.flatMap((part) => [part.structural?.name, part.semantic?.name])
  ].filter(Boolean) as string[]))).sort();
  const fullCss = [...keyframeBlocks, cssText].filter(Boolean).join('\n');
  const styleChunks = fullCss ? [{ id: `${scopeId}:component`, layer: 'components', cssText: fullCss, critical: true, dependencies: [] }] : [];
  return { scopeId, nodes, cssText: fullCss, roleNames, styleChunks, ...(keyframeBlocks.length > 0 ? { keyframeBlocks } : {}) };
}

interface RoleDeclarations {
  local: ReadonlyMap<string, VisualRoleDeclarationNode>;
  imported: ReadonlyMap<string, VisualRoleDeclarationNode> | undefined;
}

function resolveUse(
  use: VisualRoleUseNode,
  expectedCategory: VisualRoleCategory,
  roles: RoleDeclarations,
  graph: ReactiveGraph,
  diagnostics: DiagnosticCollector,
  designSystem: VisualDesignSystem | undefined,
  scopeId: string
): VisualResolvedRole {
  const material = materializeRole(use.name, roles, diagnostics, [], use.span, designSystem);
  if (!material) {
    diagnostics.error(
      'VX_VISUAL_UNKNOWN_ROLE',
      `Visual role '@${use.name}' is not defined by VX, the design system, or this component.`,
      use.span,
      `Declare '@${use.name} { ... }' at the top level of #view or use a known role.`
    );
    return { name: use.name, category: expectedCategory, properties: [], states: [], sources: [] };
  }

  if (material.category !== expectedCategory) {
    diagnostics.error(
      'VX_VISUAL_ROLE_CATEGORY',
      `Role '@${use.name}' is ${material.category}, but it is being used as ${expectedCategory}.`,
      use.span
    );
  }

  const properties = [...material.properties];
  const seenArgs = new Set<string>();
  for (const argument of use.arguments) {
    if (seenArgs.has(argument.name)) continue;
    seenArgs.add(argument.name);
    const propertyName = Object.hasOwn(material.argumentMap, argument.name) ? material.argumentMap[argument.name] : undefined;
    if (!propertyName) {
      diagnostics.error(
        'VX_VISUAL_UNKNOWN_ARGUMENT',
        `Role '@${use.name}' does not accept argument '${argument.name}'.`,
        argument.span
      );
      continue;
    }
    if (propertyName === 'reverse' && (use.name === 'column' || use.name === 'row')) {
      const axis = use.name;
      const value = argument.expression.text.trim();
      if (value === 'false') continue;
      const reversed = JSON.stringify(`${axis}-reverse`);
      const text = value === 'true' ? reversed : `(${value}) ? ${reversed} : "${axis}"`;
      properties.push({ kind: 'VisualRoleProperty', name: 'flexDirection', expression: expression(text, argument.span), span: argument.span });
    } else {
      properties.push({ kind: 'VisualRoleProperty', name: propertyName, expression: argument.expression, span: argument.span });
    }
  }

  for (const property of properties) validateVisualProperty(property, diagnostics, designSystem);
  for (const state of material.states) for (const property of state.properties) validateVisualProperty(property, diagnostics, designSystem);
  for (const step of material.keyframes ?? []) for (const property of step.properties) validateVisualProperty(property, diagnostics, designSystem);
  for (const pseudo of material.pseudos ?? []) for (const property of pseudo.properties) validateVisualProperty(property, diagnostics, designSystem);
  for (const selector of material.selectors ?? []) for (const property of selector.properties) validateVisualProperty(property, diagnostics, designSystem);

  const resolvedProperties = mergeResolvedProperties(properties, material.sources.at(-1) ?? use.name, graph, designSystem);
  const states: VisualResolvedState[] = material.states.map((state) => ({
    condition: state.condition,
    properties: mergeResolvedProperties(state.properties, material.sources.at(-1) ?? use.name, graph, designSystem)
  }));

  for (const state of states) {
    for (const property of state.properties) {
      if (property.mode === 'dynamic') {
        diagnostics.error(
          'VX_VISUAL_DYNAMIC_STATE_PROPERTY',
          `Visual condition '${state.condition.name}' cannot contain reactive property '${property.name}' in Phase 2.`,
          property.expression.span,
          'Move the reactive choice to the base role property, or express it through a semantic widget state.'
        );
      }
    }
  }

  const keyframesName = material.keyframes?.length
    ? registerKeyframes(scopeId, use.name, material.keyframes, diagnostics)
    : undefined;

  return {
    name: use.name,
    category: material.category,
    properties: resolvedProperties,
    states,
    sources: material.sources,
    ...(keyframesName ? { keyframesName } : {}),
    ...(material.pseudos?.length ? { pseudoRules: emitPseudoRules(use.name, material.pseudos, diagnostics) } : {}),
    ...(material.selectors?.length || material.extraCss.length ? {
      selectorRules: [
        ...material.extraCss.map((rule) => `__SELECTOR__ ${rule}`),
        ...(material.selectors?.length ? emitSelectorRules(use.name, material.selectors, diagnostics) : [])
      ]
    } : {}),
    ...(material.rawCss ? { rawCss: material.rawCss } : {}),
  };
}

function materializeRole(
  name: string,
  roles: RoleDeclarations,
  diagnostics: DiagnosticCollector,
  stack: string[],
  span: SourceSpan,
  designSystem?: VisualDesignSystem
): RoleMaterial | null {
  if (stack.includes(name)) {
    diagnostics.error(
      'VX_VISUAL_ROLE_CYCLE',
      `Visual role composition contains a cycle: ${[...stack, name].map((part) => `@${part}`).join(' -> ')}.`,
      span
    );
    return null;
  }

  const builtin = getBuiltinRole(name);
  const imported = roles.imported?.get(name);
  const external = imported ? undefined : designSystem?.roles?.[name];
  const local = roles.local.get(name);
  if (!builtin && !external && !imported && !local) return null;

  const category: VisualRoleCategory = external?.category ?? builtin?.category ?? 'semantic';
  const properties: VisualRolePropertyNode[] = [];
  const states: Array<{ condition: VisualResolvedCondition; properties: VisualRolePropertyNode[] }> = [];
  const sources: string[] = [];
  const extraCss: string[] = [];
  const argumentMap: Record<string, string> = {};
  const pseudos: VisualPseudoBlockNode[] = [];
  const selectors: VisualSelectorBlockNode[] = [];
  const rawCss: string[] = [];
  let keyframes: VisualKeyframeStepNode[] | undefined;
  const inherit = (composed: RoleMaterial): void => {
    properties.push(...composed.properties);
    states.push(...composed.states);
    sources.push(...composed.sources);
    extraCss.push(...composed.extraCss);
    Object.assign(argumentMap, composed.argumentMap);
    pseudos.push(...composed.pseudos ?? []);
    selectors.push(...composed.selectors ?? []);
    if (composed.rawCss) rawCss.push(composed.rawCss);
    if (composed.keyframes?.length) keyframes = composed.keyframes;
  };

  if (builtin) {
    sources.push(`builtin:${name}`);
    Object.assign(argumentMap, builtin.arguments ?? {});
    for (const [propertyName, value] of Object.entries(builtin.properties)) {
      properties.push(makeProperty(propertyName, value, span));
    }
    for (const [conditionName, conditionProperties] of Object.entries(builtin.states ?? {})) {
      states.push({
        condition: resolveCondition(conditionName, [], diagnostics, span, designSystem),
        properties: Object.entries(conditionProperties).map(([propertyName, value]) => makeProperty(propertyName, value, span))
      });
    }
    if (builtin.extraCss) extraCss.push(builtin.extraCss);
  }

  if (external) {
    for (const composedName of external.uses ?? []) {
      const composed = materializeRole(composedName, roles, diagnostics, [...stack, name], span, designSystem);
      if (!composed) continue;
      if (composed.category !== category) {
        diagnostics.error(
          'VX_VISUAL_ROLE_CATEGORY',
          `Design-system role '@${name}' cannot compose ${composed.category} role '@${composedName}'.`,
          span
        );
        continue;
      }
      inherit(composed);
    }
    for (const [propertyName, value] of Object.entries(external.properties)) {
      properties.push(makeProperty(propertyName, value, span));
    }
    for (const [conditionName, conditionProperties] of Object.entries(external.states ?? {})) {
      states.push({
        condition: resolveCondition(conditionName, [], diagnostics, span, designSystem),
        properties: Object.entries(conditionProperties).map(([propertyName, value]) => makeProperty(propertyName, value, span))
      });
    }
    Object.assign(argumentMap, external.arguments ?? {});
    sources.push(`design:${designSystem?.name ?? 'application'}:${name}`);
  }

  for (const declaration of [imported, local]) {
    if (!declaration) continue;
    for (const composedName of declaration.uses) {
      const composed = materializeRole(composedName, roles, diagnostics, [...stack, name], declaration.span, designSystem);
      if (!composed) continue;
      if (composed.category !== 'semantic') {
        diagnostics.error(
          'VX_VISUAL_HIDDEN_LAYOUT_COMPOSITION',
          `Semantic role '@${name}' cannot compose structural role '@${composedName}'.`,
          declaration.span,
          'Attach structural capabilities such as @grid directly to the view node.'
        );
        continue;
      }
      inherit(composed);
    }

    properties.push(...declaration.properties);
    for (const state of declaration.states) {
      states.push({
        condition: resolveCondition(state.condition.name, state.condition.arguments, diagnostics, state.span, designSystem),
        properties: state.properties
      });
    }
    pseudos.push(...declaration.pseudos ?? []);
    selectors.push(...declaration.selectors ?? []);
    if (declaration.rawCss) {
      // Raw CSS bypasses the typed vocabulary but still belongs to this role's rule: it may not close it or leave the stylesheet.
      if (/[{}<]/.test(declaration.rawCss)) {
        diagnostics.error(
          'VX_VISUAL_INVALID_RAW_CSS',
          `The 'css { }' block of role '@${name}' may only contain declarations.`,
          declaration.span,
          "Remove '{', '}' and '<'; use 'when', 'before', 'after' or a selector combinator for other rules."
        );
      } else {
        rawCss.push(declaration.rawCss);
      }
    }
    if (declaration.keyframes?.length) keyframes = declaration.keyframes;
    sources.push(declaration === local ? `local:${name}` : `import:${name}`);
  }

  return {
    name,
    category,
    properties,
    states: mergeStates(states),
    sources,
    extraCss,
    argumentMap,
    // Propagate advanced visual fields from the local declaration
    ...(keyframes?.length ? { keyframes } : {}),
    ...(pseudos.length ? { pseudos } : {}),
    ...(selectors.length ? { selectors } : {}),
    ...(rawCss.length ? { rawCss: rawCss.join(' ') } : {}),
  };
}

function validateVisualProperty(property: VisualRolePropertyNode, diagnostics: DiagnosticCollector, designSystem?: VisualDesignSystem): void {
  if (!isSupportedVisualProperty(property.name)) {
    diagnostics.error(
      'VX_VISUAL_UNKNOWN_PROPERTY',
      `Visual property '${property.name}' is not part of the VX visual vocabulary.`,
      property.span,
      'Use a typed VX visual property or extend the target through an explicit integration.'
    );
    return;
  }
  const assetContract = inspectVisualAssetReference(property.name, property.expression.text, designSystem);
  if (assetContract.issue) {
    diagnostics.error(assetContract.issue.code, assetContract.issue.message, property.span, 'Declare an integrity-pinned design-system asset and reference it as asset.<name>.');
    return;
  }
  const tokenContract = inspectVisualThemeToken(property.name, property.expression.text, designSystem);
  if (tokenContract.issue) {
    diagnostics.error(
      tokenContract.issue.code,
      tokenContract.issue.message,
      property.span,
      tokenContract.issue.expected
        ? `Use one of: ${tokenContract.issue.expected.join(', ')}.`
        : 'Use a typed token supported by this visual property or an explicit non-token visual value.'
    );
    return;
  }
  // Pre-validate the value to detect unsafe raw values early
  const declarations = visualPropertyToCss(property.name, property.expression.text);
  if (declarations) {
    for (const decl of declarations) {
      if (decl.value.includes(UNSAFE_VALUE_SENTINEL)) {
        diagnostics.error(
          'VX_VISUAL_UNSAFE_VALUE',
          `Visual property '${property.name}' contains a value that cannot be safely emitted: ${property.expression.text}.`,
          property.span,
          "Use css { \"...\" } for arbitrary CSS values that cannot be expressed through VX visual properties."
        );
        break;
      }
    }
  }
}

function mergeResolvedProperties(
  properties: VisualRolePropertyNode[],
  sourceRole: string,
  graph: ReactiveGraph,
  designSystem?: VisualDesignSystem
): VisualResolvedProperty[] {
  const map = new Map<string, VisualResolvedProperty>();
  for (const property of properties) {
    const references = collectReferencedIdentifiers(property.expression.text);
    const css = visualPropertyToCss(property.name, property.expression.text);
    // `typography: label.md` names a type scale. It stays a token even when the component has a prop called `label`.
    const typographyToken = property.name === 'typography' && /^[a-z]+\.[a-z0-9]+$/.test(property.expression.text.trim()) && Boolean(css?.length);
    const mode = !typographyToken && !CATALOG_PROPERTIES.has(property) && [...references].some((reference) => graph.nodes.has(reference)) ? 'dynamic' : 'static';
    const cssName = css?.[0]?.name ?? property.name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
    const tokenContract = inspectVisualThemeToken(property.name, property.expression.text, designSystem);
    const assetContract = inspectVisualAssetReference(property.name, property.expression.text, designSystem);
    map.set(property.name, {
      name: property.name,
      cssName,
      expression: property.expression,
      mode,
      sourceRole,
      ...(tokenContract.reference ? { tokenName: tokenContract.reference.name, tokenKind: tokenContract.reference.kind } : {}),
      ...(assetContract.reference ? { assetName: assetContract.reference.name, assetPublicPath: assetContract.reference.publicPath, assetIntegrity: assetContract.reference.integrity } : {})
    });
  }
  return [...map.values()];
}

function mergeStates(
  states: Array<{ condition: VisualResolvedCondition; properties: VisualRolePropertyNode[] }>
): Array<{ condition: VisualResolvedCondition; properties: VisualRolePropertyNode[] }> {
  const map = new Map<string, { condition: VisualResolvedCondition; properties: VisualRolePropertyNode[] }>();
  for (const state of states) {
    const key = conditionKey(state.condition);
    const previous = map.get(key);
    map.set(key, previous ? { condition: state.condition, properties: [...previous.properties, ...state.properties] } : state);
  }
  return [...map.values()];
}


function validateCompositions(localRoles: Map<string, VisualRoleDeclarationNode>, diagnostics: DiagnosticCollector, designSystem?: VisualDesignSystem, imported?: ReadonlyMap<string, VisualRoleDeclarationNode>): void {
  for (const role of localRoles.values()) {
    const seen = new Set<string>();
    for (const used of role.uses) {
      if (seen.has(used)) {
        diagnostics.error('VX_VISUAL_DUPLICATE_COMPOSITION', `Role '@${role.name}' composes '@${used}' more than once.`, role.span);
      }
      seen.add(used);
      if (!localRoles.has(used) && !imported?.has(used) && !getBuiltinRole(used) && !designSystem?.roles?.[used]) {
        diagnostics.error('VX_VISUAL_UNKNOWN_COMPOSED_ROLE', `Role '@${role.name}' composes unknown role '@${used}'.`, role.span);
      }
    }
  }
}


/**
 * Properties that come from the built-in catalog or a design system. Their values are token names,
 * never references to the component's script, even when a declaration happens to share the name.
 */
const CATALOG_PROPERTIES = new WeakSet<VisualRolePropertyNode>();

function makeProperty(name: string, value: string, span: SourceSpan): VisualRolePropertyNode {
  const property: VisualRolePropertyNode = { kind: 'VisualRoleProperty', name, expression: expression(value, span), span };
  CATALOG_PROPERTIES.add(property);
  return property;
}

function expression(text: string, span: SourceSpan): ExpressionNode {
  return { kind: 'Expression', text, span };
}

function conditionKey(condition: VisualResolvedCondition): string {
  return `${condition.name}:${condition.arguments.map((argument) => `${argument.name ?? ''}=${argument.expression.text}`).join(',')}`;
}


// ─── CSS pseudo-element name map ─────────────────────────────────────────────


// ─── Selector combinator → CSS combinator map ────────────────────────────────


/**
 * Emits the main CSS block for all resolved nodes in the component scope.
 * Handles base properties, state conditions, pseudo-elements, relational
 * selectors, and raw CSS escape hatches per node.
 */


/**
 * Collects all @keyframes blocks from resolved nodes.
 * Deduplicates by keyframes name within the scope.
 * Emits VX_VISUAL_DUPLICATE_KEYFRAME when the same name appears more than once.
 */


// Side-channel registry: scopeId-roleName → { name, steps }


/**
 * Registers keyframe steps for a role so collectKeyframeBlocks can emit them.
 * Called from resolveUse when a role has keyframes.
 */


/**
 * Emits CSS rules for pseudo-element blocks.
 * Uses '__SELECTOR__' as a placeholder replaced at emit time.
 */


/**
 * Emits CSS rules for relational selector blocks.
 * Uses '__SELECTOR__' as a placeholder replaced at emit time.
 */

