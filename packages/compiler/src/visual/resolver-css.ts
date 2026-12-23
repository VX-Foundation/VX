import type {
  VisualDesignSystem,
  VisualKeyframeStepNode,
  VisualPseudoBlockNode,
  VisualResolvedCondition,
  VisualResolvedNode,
  VisualResolvedProperty,
  VisualResolvedRole,
  VisualSelectorBlockNode
} from '@vx-foundation/types';
import { visualTokenCssCustomProperty } from './token-contract.js';

import type { DiagnosticCollector } from '../analyze/diagnostics.js';
import { isEmittableCssValue, visualAssetPropertyToCss, visualPropertyToCss } from './properties.js';

/** CSS properties that take a list: several VX properties contribute to one declaration instead of overwriting it. */
const COMBINED_DECLARATIONS: Readonly<Record<string, string>> = { filter: ' ', 'backdrop-filter': ' ', transform: ' ', 'box-shadow': ', ' };

function combineDeclarations(declarations: readonly string[]): string[] {
  const combined = new Map<string, string>();
  const output: string[] = [];
  for (const declaration of declarations) {
    const separator = declaration.indexOf(': ');
    const name = declaration.slice(0, separator);
    const joiner = Object.hasOwn(COMBINED_DECLARATIONS, name) ? COMBINED_DECLARATIONS[name] : undefined;
    if (separator === -1 || joiner === undefined) { output.push(declaration); continue; }
    const value = declaration.slice(separator + 2, -1);
    const previous = combined.get(name);
    if (previous === undefined) output.push(name);
    combined.set(name, previous === undefined ? value : `${previous}${joiner}${value}`);
  }
  return output.map((entry) => combined.has(entry) ? `${entry}: ${combined.get(entry)!};` : entry);
}

function propertyCss(property: VisualResolvedProperty, diagnostics: DiagnosticCollector): string[] {
  const declarations = property.assetPublicPath
    ? visualAssetPropertyToCss(property.name, property.assetPublicPath)
    : visualPropertyToCss(property.name, property.expression.text);
  if (!declarations) {
    diagnostics.error(
      'VX_VISUAL_UNKNOWN_PROPERTY',
      `Visual property '${property.name}' is not part of the VX visual vocabulary.`,
      property.expression.span
    );
    return [];
  }
  const result: string[] = [];
  for (const decl of declarations) {
    if (decl.value !== '' && !isEmittableCssValue(decl.value)) {
      diagnostics.error(
        'VX_VISUAL_UNSAFE_VALUE',
        `Visual property '${property.name}' contains a value that cannot be safely emitted: ${property.expression.text}.`,
        property.expression.span,
        "Use css { \"...\" } for arbitrary CSS values that cannot be expressed through VX visual properties."
      );
      continue;
    }
    if (decl.value !== '') result.push(`${decl.name}: ${decl.value};`);
  }
  return result;
}

function emitResolvedRoleCss(
  lines: string[],
  selector: string,
  roles: VisualResolvedRole[],
  diagnostics: DiagnosticCollector
): void {
  const declarations = roles.flatMap((role) => role.properties).filter((property) => property.mode === 'static');
  const css = combineDeclarations(declarations.flatMap((property) => propertyCss(property, diagnostics)));
  if (roles.some((role) => role.category === 'structural')) css.unshift('container-type: inline-size;');
  if (css.length > 0) lines.push(`${selector} { ${css.join(' ')} }`);
  for (const role of roles) {
    for (const state of role.states) {
      const stateCss = state.properties
        .filter((property) => property.mode === 'static')
        .flatMap((property) => propertyCss(property, diagnostics));
      if (stateCss.length > 0) emitConditionRule(lines, selector, state.condition, combineDeclarations(stateCss).join(' '));
    }
  }
}

function emitConditionRule(lines: string[], selector: string, condition: VisualResolvedCondition, body: string): void {
  if (condition.selector) {
    const selectors = condition.selector.split(',').map((suffix) => `${selector}${suffix.trim()}`).join(', ');
    lines.push(`${selectors} { ${body} }`);
    return;
  }
  if (condition.media) {
    lines.push(`@media ${condition.media} { ${selector} { ${body} } }`);
    return;
  }
  if (condition.container) {
    lines.push(`@container ${condition.container} { ${selector} { ${body} } }`);
  }
}

export function emitThemeCss(designSystem?: VisualDesignSystem): string {
  if (!designSystem || (!designSystem.tokens && !designSystem.modes)) return '';
  const selector = `:root, [data-vx-design-system=${JSON.stringify(designSystem.name)}]`;
  const lines: string[] = [];
  assertUniqueThemeCustomProperties(designSystem);
  const base = Object.entries(designSystem.tokens ?? {}).map(([name, value]) => `${visualTokenCssCustomProperty(name)}: ${String(value)};`).join(' ');
  if (base) lines.push(`${selector} { ${base} }`);
  for (const [mode, tokens] of Object.entries(designSystem.modes ?? {})) {
    const declarations = Object.entries(tokens).map(([name, value]) => `${visualTokenCssCustomProperty(name)}: ${String(value)};`).join(' ');
    if (mode === 'dark' || mode === 'light') {
      lines.push(`@media (prefers-color-scheme: ${mode}) { ${selector} { ${declarations} } }`);
    }
    lines.push(`[data-vx-mode=${JSON.stringify(mode)}] { ${declarations} }`);
  }
  return lines.join('\n');
}

function assertUniqueThemeCustomProperties(designSystem: VisualDesignSystem): void {
  const owners = new Map<string, string>();
  const maps = [designSystem.tokens ?? {}, ...Object.values(designSystem.modes ?? {})];
  for (const tokens of maps) {
    for (const name of Object.keys(tokens)) {
      const customProperty = visualTokenCssCustomProperty(name);
      const existing = owners.get(customProperty);
      if (existing && existing !== name) {
        throw new Error(`VX_VISUAL_TOKEN_CSS_VARIABLE_COLLISION: Design-system tokens '${existing}' and '${name}' both project to '${customProperty}'.`);
      }
      owners.set(customProperty, name);
    }
  }
}

const PSEUDO_CSS_NAMES: Record<string, string> = {
  before: '::before', after: '::after', placeholder: '::placeholder',
  selection: '::selection', firstLine: '::first-line', firstLetter: '::first-letter',
  marker: '::marker', backdrop: '::backdrop'
};

const SELECTOR_CSS_COMBINATORS: Record<string, (sel: string) => string> = {
  child: (sel) => ` > ${sel}`,
  has: (sel) => `:has(${sel})`,
  not: (sel) => `:not(${sel})`,
  sibling: (sel) => ` ~ ${sel}`,
  adjacent: (sel) => ` + ${sel}`,
  is: (sel) => `:is(${sel})`,
  where: (sel) => `:where(${sel})`
};

export function emitVisualCss(
  _scopeId: string,
  nodes: VisualResolvedNode[],
  diagnostics: DiagnosticCollector
): string {
  const lines: string[] = [];

  for (const node of nodes) {
    if (node.classNames.length === 0) continue;
    const selector = `.${node.classNames[0]}`;
    const roles = [
      ...(node.structural ? [node.structural] : []),
      ...(node.semantic ? [node.semantic] : [])
    ];
    if (roles.length > 0) emitResolvedRoleCss(lines, selector, roles, diagnostics);
    for (const role of roles) {
      if (role.pseudoRules) lines.push(...role.pseudoRules.map((rule) => rule.replace('__SELECTOR__', selector)));
      if (role.selectorRules) lines.push(...role.selectorRules.map((rule) => rule.replace('__SELECTOR__', selector)));
      if (role.rawCss) lines.push(`${selector} { ${role.rawCss} }`);
    }
    for (const part of node.parts) {
      if (part.classNames.length === 0) continue;
      const partSelector = `.${part.classNames[0]}`;
      const partRoles = [
        ...(part.structural ? [part.structural] : []),
        ...(part.semantic ? [part.semantic] : [])
      ];
      if (partRoles.length > 0) emitResolvedRoleCss(lines, partSelector, partRoles, diagnostics);
      for (const role of partRoles) {
        if (role.pseudoRules) lines.push(...role.pseudoRules.map((rule) => rule.replace('__SELECTOR__', partSelector)));
        if (role.selectorRules) lines.push(...role.selectorRules.map((rule) => rule.replace('__SELECTOR__', partSelector)));
        if (role.rawCss) lines.push(`${partSelector} { ${role.rawCss} }`);
      }
    }
  }

  return lines.join('\n');
}

const keyframeRegistry = new Map<string, { name: string; steps: VisualKeyframeStepNode[] }>();

export function resetKeyframesForScope(scopeId: string): void {
  for (const key of [...keyframeRegistry.keys()]) {
    if (key.startsWith(`${scopeId}-`)) keyframeRegistry.delete(key);
  }
}


export function collectKeyframeBlocks(
  scopeId: string,
  _nodes: VisualResolvedNode[]
): string[] {
  return [...keyframeRegistry.entries()]
    .filter(([key]) => key.startsWith(`${scopeId}-`))
    .map(([, { name, steps }]) => {
      const body = steps.map((step) => {
        const stop = step.stop === 'from' ? 'from' : step.stop === 'to' ? 'to' : `${step.stop}%`;
        const declarations = step.properties
          .flatMap((p) => visualPropertyToCss(p.name, p.expression.text) ?? [])
          .filter((d) => isEmittableCssValue(d.value))
          .map((d) => `${d.name}: ${d.value};`);
        return `  ${stop} { ${combineDeclarations(declarations).join(' ')} }`;
      }).join('\n');
      return `@keyframes ${name} {\n${body}\n}`;
    });
}

export function registerKeyframes(
  scopeId: string,
  roleName: string,
  steps: VisualKeyframeStepNode[],
  diagnostics: DiagnosticCollector
): string {
  const animationName = `${scopeId}-${roleName}`;
  const registered = keyframeRegistry.get(animationName);
  // A role applied to several widgets resolves once per use and shares one animation.
  if (registered?.steps === steps) return animationName;
  if (registered) {
    diagnostics.error(
      'VX_VISUAL_DUPLICATE_KEYFRAME',
      `Keyframe animation '${animationName}' is defined more than once in this scope.`,
      steps[0]!.span,
      `Each role can only define one keyframes block. Rename one of the '@${roleName}' roles.`
    );
  } else {
    keyframeRegistry.set(animationName, { name: animationName, steps });
  }
  return animationName;
}

export function emitPseudoRules(
  roleName: string,
  pseudos: VisualPseudoBlockNode[],
  diagnostics: DiagnosticCollector
): string[] {
  const rules: string[] = [];
  for (const pseudo of pseudos) {
    const cssPseudo = PSEUDO_CSS_NAMES[pseudo.pseudo];
    if (!cssPseudo) {
      diagnostics.error(
        'VX_VISUAL_INVALID_PSEUDO',
        `Unknown pseudo-element '${pseudo.pseudo}' in role '@${roleName}'.`,
        pseudo.span,
        `Supported pseudo-elements: ${Object.keys(PSEUDO_CSS_NAMES).join(', ')}.`
      );
      continue;
    }
    const declarations = pseudo.properties
      .flatMap((p) => {
        const css = visualPropertyToCss(p.name, p.expression.text);
        if (!css) return [];
        return css.filter((d) => isEmittableCssValue(d.value)).map((d) => `${d.name}: ${d.value};`);
      });
    if (declarations.length > 0) rules.push(`__SELECTOR__${cssPseudo} { ${combineDeclarations(declarations).join(' ')} }`);
  }
  return rules;
}

/** A selector argument must stay one selector: a top-level comma or a rule delimiter would escape the role's scope. */
function isContainedSelector(selector: string): boolean {
  if (/[{}<;]/.test(selector)) return false;
  let depth = 0;
  for (const char of selector) {
    if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth -= 1;
    else if (char === ',' && depth === 0) return false;
    if (depth < 0) return false;
  }
  return depth === 0;
}

export function emitSelectorRules(
  roleName: string,
  selectors: VisualSelectorBlockNode[],
  diagnostics: DiagnosticCollector
): string[] {
  const rules: string[] = [];
  for (const block of selectors) {
    const combinatorFn = SELECTOR_CSS_COMBINATORS[block.combinator];
    if (!combinatorFn) {
      diagnostics.error(
        'VX_VISUAL_INVALID_SELECTOR',
        `Unknown selector combinator '${block.combinator}' in role '@${roleName}'.`,
        block.span,
        `Supported combinators: ${Object.keys(SELECTOR_CSS_COMBINATORS).join(', ')}.`
      );
      continue;
    }
    if (!block.selector.trim()) {
      diagnostics.error(
        'VX_VISUAL_INVALID_SELECTOR',
        `Selector combinator '${block.combinator}' in role '@${roleName}' requires a non-empty CSS selector argument.`,
        block.span
      );
      continue;
    }
    if (!isContainedSelector(block.selector)) {
      diagnostics.error(
        'VX_VISUAL_INVALID_SELECTOR',
        `Selector '${block.selector}' in role '@${roleName}' would style elements outside the role.`,
        block.span,
        "Use one selector without '{', '}', ';' or '<'; group alternatives with ':is(a, b)'."
      );
      continue;
    }
    const cssSelector = `__SELECTOR__${combinatorFn(block.selector)}`;
    const declarations = block.properties
      .flatMap((p) => {
        const css = visualPropertyToCss(p.name, p.expression.text);
        if (!css) return [];
        return css.filter((d) => isEmittableCssValue(d.value)).map((d) => `${d.name}: ${d.value};`);
      });
    if (declarations.length > 0) rules.push(`${cssSelector} { ${combineDeclarations(declarations).join(' ')} }`);
  }
  return rules;
}
