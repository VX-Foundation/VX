import type {
  DataProgramIR,
  MetaBlockNode,
  ScriptBlockNode,
  ViewBlockNode,
  ViewNode,
  ViewSourceMapEntry,
  VisualProgramIR,
} from '@vx-foundation/types';
import type { ReactiveGraph } from '../analyze/graph-builder.js';
import type { ComponentCodegenContext } from '../components/codegen-context.js';
import { generateModuleImports } from './component-module.js';
import { generateApplicationMount, generateComponentFactory, generateHeadlessFactory } from './component-factory.js';
import { collectSymbols, countLines, createViewBindings } from './dom-helpers.js';
import type { ComponentSymbols } from './dom-helpers.js';
import { generateSetup } from './dom-setup.js';
import { DomEmitter } from './dom-emitter.js';
import { emitMetadataObject } from './metadata.js';
import { isInteractive } from '../components/interaction.js';

export interface GeneratedDomCode {
  code: string;
  viewSourceMap: ViewSourceMapEntry[];
}

/** Generates executable, zero-VDOM client code targeting native DOM. */
export function generateDomCode(
  scriptBlock: ScriptBlockNode | undefined,
  metaBlock: MetaBlockNode | undefined,
  viewBlock: ViewBlockNode | undefined,
  graph: ReactiveGraph,
  data: DataProgramIR,
  visual?: VisualProgramIR,
  component?: ComponentCodegenContext
): GeneratedDomCode {
  const symbols = collectSymbols(scriptBlock, component);
  const moduleImports = generateModuleImports(component);
  const imports = [
    'state',
    'derive',
    'effect',
    'managedEffect',
    'createAction',
    'createQuery',
    'createRuntimeContext',
    'createOwnerId',
    'createCleanupStack',
    'disposeCleanupStack',
    'attachQueryBrowserEvents',
    'acquireStore',
    'setWidgetProperty',
    'markWidget',
    'markViewSource',
    'onWidgetEvent',
    'structuralMount',
    'collectionMount',
    'selectPatternBranch',
    'createServerAction',
    'attachVisualIntent',
    'setVisualProperty',
    'applyVisualSemantics',
    'componentProp',
    'componentModel',
    'createComponentScope',
    'onComponentScopeMount',
    'mountComponentScope',
    'provideComponentContext',
    'acquireComponentContext',
    'disposeComponentScope',
    'createOutputDispatcher',
    'mountContentRegion',
    'applyVisualPart',
    'applyForwardedBindings',
    'assignComponentRef',
    'createComponentHandle',
    'dynamicComponentMount',
    'portalMount',
    'mountExternalIsland',
    'removeComponentRange',
    'claimHydrationElement',
    'claimHydrationComment',
    'claimHydrationText'
  ];
  const hasServerStream = (scriptBlock?.statements ?? []).some(
    (statement) => statement.kind === 'ActionDeclaration' && statement.streaming === true
  );
  if (hasServerStream) imports.push('createServerStream');
  if (component?.hot) imports.push('trackHotState', 'createHotComponent', 'replaceHotComponent');

  let code = moduleImports.code;
  code += `import { ${imports.join(', ')} } from '@vx-foundation/runtime/client';\n`;
  if (data.schemas.length > 0 || data.forms.length > 0 || viewUsesFormsBindings(viewBlock)) code += `import { schema, createForm } from '@vx-foundation/forms';\nimport { bindFormElement, bindFormField, bindFieldError, bindFormError, bindErrorSummary } from '@vx-foundation/forms/client';\n`;
  code += `\n`;
  code += `function __vxRunCleanup(cleanups) { disposeCleanupStack(cleanups); }\n\n`;
  code += generateSetup(scriptBlock, graph, data, symbols, component, moduleImports.headlessFactories, moduleImports.componentFactories);
  if (metaBlock) {
    code += `export function resolveMetadata(ctx = {}) {\n`;
    code += `  return Object.freeze(${emitMetadataObject(metaBlock, createViewBindings(symbols, 'ctx'))});\n`;
    code += `}\n\n`;
  }
  if (component?.moduleKind === 'headless') {
    code += generateHeadlessFactory(component.contract);
    return { code, viewSourceMap: [] };
  }
  const templateStartLine = countLines(code);
  const template = generateTemplate(viewBlock, symbols, visual, component, moduleImports.componentFactories, moduleImports.externalModules);
  code += template.code;
  code += generateComponentFactory(Boolean(viewBlock), component?.hot ? component.contract.id : undefined);
  code += generateApplicationMount();
  const moduleId = component?.contract.id ?? 'vx-component';
  const interactive = isInteractive(scriptBlock, viewBlock, component);
  code += `export const __vxComponent = Object.freeze({ id: ${JSON.stringify(moduleId)}, interactive: ${String(interactive)} });\n`;
  return {
    code,
    viewSourceMap: template.viewSourceMap.map((entry) => ({
      ...entry,
      generated: {
        startLine: entry.generated.startLine + templateStartLine,
        endLine: entry.generated.endLine + templateStartLine
      }
    })).sort((left, right) => left.generated.startLine - right.generated.startLine)
  };
}

function viewUsesFormsBindings(viewBlock: ViewBlockNode | undefined): boolean {
  return viewBlock?.children.some(containsFormsBindings) ?? false;
}

function containsFormsBindings(node: ViewNode): boolean {
  if (node.kind === 'Widget') {
    const properties = new Set(node.properties.filter((property) => property.kind === 'PropBinding').map((property) => property.name));
    const controllerWidget = node.tagName === 'Form' || node.tagName === 'FormError' || node.tagName === 'ErrorSummary';
    const fieldWidget = ['Input', 'TextArea', 'Select', 'Checkbox', 'Radio', 'Switch', 'Slider', 'FieldError'].includes(node.tagName);
    if ((controllerWidget && properties.has('controller')) || (fieldWidget && properties.has('field'))) return true;
    return node.children.some(containsFormsBindings);
  }
  if (node.kind === 'WhenBlock') {
    return node.branches.some((branch) => branch.children.some(containsFormsBindings)) || (node.fallback?.some(containsFormsBindings) ?? false);
  }
  if (node.kind === 'IfBlock') return node.branches.some((branch) => branch.children.some(containsFormsBindings));
  if (node.kind === 'KeyedCollection') {
    return node.children.some(containsFormsBindings) || node.fallbacks.some((fallback) => fallback.children.some(containsFormsBindings));
  }
  return false;
}

function generateTemplate(
  viewBlock: ViewBlockNode | undefined,
  symbols: ComponentSymbols,
  visual: VisualProgramIR | undefined,
  component: ComponentCodegenContext | undefined,
  componentFactories: ReadonlyMap<string, string>,
  externalModules: ReadonlyMap<string, string>
): { code: string; viewSourceMap: ViewSourceMapEntry[] } {
  let code = `export function template(ctx, content = {}, parts = {}, forwarded = {}) {
`;
  code += `  const root = document.createDocumentFragment();
`;
  const emitter = new DomEmitter(symbols, visual, component, componentFactories, externalModules);

  if (viewBlock) {
    for (const node of viewBlock.children) emitter.walk(node, 'root', 1, 'ctx', 'ctx.__vxCleanup', 'content', 'parts', {});
    code += emitter.code;
  }

  // The context belongs to this component. Future reactive mounts must create
  // fresh nodes, even when the initial template ran inside a hydration range.
  code += `  delete ctx.__vxRuntime.hydration;
  return root;
`;
  code += `}

`;
  return { code, viewSourceMap: emitter.viewSourceMap };
}
