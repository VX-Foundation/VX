import type {
  DataProgramIR,
  MetaBlockNode,
  ScriptBlockNode,
  ViewBlockNode,
  ViewNode,
  VisualProgramIR,
  VisualResolvedNode,
  WidgetNode
} from '@vx-foundation/types';
import type { ComponentCodegenContext, ComponentCodegenImport } from '../components/codegen-context.js';
import type { ReactiveGraph } from '../analyze/graph-builder.js';
import { componentCallProp } from '../components/contract.js';
import { staticHeadingTag } from './dom-helpers.js';
import { componentImport, contentOutletName, externalImport, setupStatements } from './component-module.js';
import { lowerExpression, type JavaScriptBinding } from './javascript.js';
import { expandInterpolatedExpression } from '../interpolation.js';
import { normalizeVisualExpression } from '../visual/expression.js';
import { emitSchemas, emitServerFormHandlers } from '../forms/codegen.js';
import { FORM_CONTROL_WIDGETS } from '../components/validation-constants.generated.js';
import { isInteractive } from '../components/interaction.js';
import { PRIMITIVE_CALL_PROPERTIES, PRIMITIVE_NATIVE_ELEMENTS } from './primitive-metadata.generated.js';
import { emitMetadataObject } from './metadata.js';
import { emitServerComponentWrapper } from './server-fragment.js';
import {
  collectServerSymbols,
  generateActions,
  generateServerHeadlessFactory,
  generateServerSetup,
  type ServerSymbols
} from './server-setup.js';

type ViewBindings = Readonly<Record<string, JavaScriptBinding>>;

interface GeneratedServerImports {
  code: string;
  componentRenderers: ReadonlyMap<string, string>;
  headlessFactories: ReadonlyMap<string, string>;
  externalRenderers: ReadonlyMap<string, string>;
}

function generateServerImports(component: ComponentCodegenContext | undefined): GeneratedServerImports {
  const lines: string[] = [];
  const componentRenderers = new Map<string, string>();
  const headlessFactories = new Map<string, string>();
  const externalRenderers = new Map<string, string>();
  let componentIndex = 0;
  let headlessIndex = 0;
  let externalIndex = 0;
  const seen = new Set<string>();
  for (const imported of component?.imports ?? []) {
    if (seen.has(imported.moduleId)) continue;
    seen.add(imported.moduleId);
    if (imported.moduleKind === 'component') {
      const local = `__vxRenderComponent_${componentIndex++}`;
      componentRenderers.set(imported.moduleId, local);
      lines.push(`import { renderComponent as ${local} } from ${JSON.stringify(imported.specifier)};`);
    } else if (imported.moduleKind === 'headless') {
      const local = `__vxCreateServerHeadless_${headlessIndex++}`;
      headlessFactories.set(imported.moduleId, local);
      lines.push(`import { createServerHeadlessModule as ${local} } from ${JSON.stringify(imported.specifier)};`);
    } else if (imported.moduleKind === 'interop' && imported.external) {
      const local = `__vxRenderExternal_${externalIndex++}`;
      externalRenderers.set(imported.moduleId, local);
      lines.push(`import { renderExternal as ${local} } from ${JSON.stringify(imported.specifier)};`);
    }
  }
  for (const serverModule of component?.serverModules ?? []) {
    const named = serverModule.bindings.map((binding) => binding.imported === binding.local ? binding.local : `${binding.imported} as ${binding.local}`);
    const clause = [serverModule.defaultImport, named.length ? `{ ${named.join(', ')} }` : undefined].filter(Boolean).join(', ');
    lines.push(clause ? `import ${clause} from ${JSON.stringify(serverModule.specifier)};` : `import ${JSON.stringify(serverModule.specifier)};`);
  }
  return { code: lines.length ? `${lines.join('\n')}\n` : '', componentRenderers, headlessFactories, externalRenderers };
}

/** Emits request-scoped server actions, setup, component rendering, and hydration metadata. */
export function generateServerCode(
  scriptBlock: ScriptBlockNode | undefined,
  metaBlock: MetaBlockNode | undefined,
  viewBlock: ViewBlockNode | undefined,
  graph: ReactiveGraph,
  data: DataProgramIR,
  visual: VisualProgramIR | undefined,
  component: ComponentCodegenContext | undefined
): string {
  const imports = generateServerImports(component);
  const symbols = collectServerSymbols(scriptBlock, component);
  let code = imports.code;
  const hasRouteStringQuery = (scriptBlock?.statements ?? []).some(
    (statement) => statement.kind === 'QueryDeclaration' && /^(['"]).*\1$/.test(statement.source.text.trim())
  );
  const hasServerStream = (scriptBlock?.statements ?? []).some(
    (statement) => statement.kind === 'ActionDeclaration' && statement.streaming === true
  );
  if (data.schemas.length || data.forms.length) code += `import { schema, createForm } from '@vx-foundation/forms';\nimport { registerServerForm, serverFormAttributes, serverFieldAttributes, serverFieldErrorAttributes, renderCsrfField, renderFormReturnField, renderMutationField, renderMethodOverride, renderErrorSummary } from '@vx-foundation/forms/server';\n`;
  code += `import { registerServerAction${hasServerStream ? ', registerServerStream' : ''}, invalidateServerTags, invalidateServerQuery, invalidateServerPath, renderIsland, renderText, renderElement, renderComment, renderExternalIsland, renderContent, renderCollection, renderStructuralRange, selectPatternBranch, acquireStore, createComponentScope, provideComponentContext, acquireComponentContext, disposeComponentScope, createCleanupStack, disposeCleanupStack, assertExternalSerializable, normalizeExternalIslandStrategy${hasRouteStringQuery ? ', optionalServerRequest' : ''} } from '@vx-foundation/runtime/server';\n\n`;
  code += emitSchemas(data.schemas, new Map());
  code += generateActions(scriptBlock, component, data.schemas);
  code += emitServerFormHandlers(data.forms, component?.contract.id ?? 'component');
  const statements = setupStatements(scriptBlock?.statements ?? [], graph);
  code += generateServerSetup(statements, data, symbols, component, imports.headlessFactories, imports.componentRenderers);

  if (metaBlock) {
    const metadataBindings = new Map<string, JavaScriptBinding>();
    for (const name of symbols.plain) metadataBindings.set(name, { root: 'ctx', path: [name] });
    code += `const __vxMetadataContexts = new WeakMap();\n`;
    code += `export async function resolveMetadata(props = {}, context, parentScope = null) {\n`;
    code += `  if (!context) throw new TypeError('VX metadata resolution requires a ServerRenderContext.');\n`;
    code += `  __vxMetadataContexts.get(context)?.__vxDispose();\n`;
    code += `  const ctx = await setupServer(props, context, {}, parentScope);\n`;
    code += `  __vxMetadataContexts.set(context, ctx);\n`;
    code += `  try { return Object.freeze(${emitMetadataObject(metaBlock, metadataBindings)}); }\n`;
    code += `  catch (error) { __vxMetadataContexts.delete(context); ctx.__vxDispose(); throw error; }\n`;
    code += `}\n\n`;
  }

  if (component?.moduleKind === 'headless') {
    code += generateServerHeadlessFactory(component.contract);
    return code;
  }

  const emitter = new ServerViewEmitter(symbols, visual, component, imports.componentRenderers, imports.externalRenderers);
  code += `async function __vxRenderView(ctx, context, content = {}) {\n`;
  code += `  let html = '';\n`;
  for (const node of viewBlock?.children ?? []) emitter.walk(node, 'html', 1, 'ctx', 'context', 'content', {});
  code += emitter.code;
  code += `  return html;\n}\n\n`;

  const moduleId = component?.contract.id ?? 'vx-component';
  const interactive = isInteractive(scriptBlock, viewBlock, component);
  code += emitServerComponentWrapper({
    moduleId,
    revision: component?.revision ?? moduleId,
    interactive,
    ...(data.fragmentCache ? { fragmentCache: data.fragmentCache } : {}),
    props: component?.contract.props ?? [],
    hasMetadata: Boolean(metaBlock)
  });
  return code;
}

class ServerViewEmitter {
  code = '';
  private id = 0;
  private sourceId = 0;

  constructor(
    private readonly symbols: ServerSymbols,
    private readonly visual: VisualProgramIR | undefined,
    private readonly component: ComponentCodegenContext | undefined,
    private readonly componentRenderers: ReadonlyMap<string, string>,
    private readonly externalRenderers: ReadonlyMap<string, string>
  ) {}

  walk(node: ViewNode, target: string, indentLevel: number, ctx: string, renderContext: string, content: string, scope: ViewBindings): void {
    const sourceId = this.nextSourceId(node);
    switch (node.kind) {
      case 'Text':
        this.line(indentLevel, `${target} += renderComment(${JSON.stringify(`vx:text:${sourceId}`)}) + renderText(${JSON.stringify(node.value)});`);
        break;
      case 'Widget':
        this.emitWidget(node, sourceId, target, indentLevel, ctx, renderContext, content, scope);
        break;
      case 'IfBlock':
        this.emitIf(node, sourceId, target, indentLevel, ctx, renderContext, content, scope);
        break;
      case 'WhenBlock':
        this.emitWhen(node, sourceId, target, indentLevel, ctx, renderContext, content, scope);
        break;
      case 'KeyedCollection':
        this.emitCollection(node, sourceId, target, indentLevel, ctx, renderContext, content, scope);
        break;
    }
  }

  private emitWidget(node: WidgetNode, sourceId: string, target: string, indentLevel: number, ctx: string, renderContext: string, content: string, scope: ViewBindings): void {
    if (node.tagName === 'Content') {
      this.line(indentLevel, `${target} += renderComment(${JSON.stringify(`vx:content:${sourceId}`)}) + await renderContent(${content}, ${JSON.stringify(contentOutletName(node))}, ${renderContext});`);
      return;
    }
    if (node.tagName === 'Dynamic') {
      this.emitDynamic(node, sourceId, target, indentLevel, ctx, renderContext, content, scope);
      return;
    }
    if (node.tagName === 'Portal') {
      this.line(indentLevel, `${target} += renderComment(${JSON.stringify(`vx:portal:${sourceId}`)});`);
      // Portal content only exists on the client, but DomEmitter still numbers every node inside it.
      // Walk the same providers and drop their output so later siblings keep matching source IDs.
      const emitted = this.code;
      this.emitContentProviders(node, this.next('portal_content'), indentLevel, ctx, renderContext, content, scope);
      this.code = emitted;
      return;
    }
    if (node.tagName === 'External') {
      this.emitExternal(node, sourceId, target, indentLevel, ctx, renderContext, content, scope);
      return;
    }
    const imported = componentImport(this.component, node.tagName);
    if (imported) {
      this.emitComponent(node, sourceId, imported, target, indentLevel, ctx, renderContext, content, scope);
      return;
    }

    const child = this.next('children');
    const attrs = this.next('attrs');
    const visualNode = this.visualNode(node);
    const tag = staticHeadingTag(node) ?? getPrimitiveTag(node.tagName, visualNode?.semantic?.name);
    this.line(indentLevel, `let ${child} = '';`);
    this.line(indentLevel, `const ${attrs} = Object.create(null);`);
    const formControllerProperty = ['Form', 'FormError', 'ErrorSummary'].includes(node.tagName) ? node.properties.find((property) => property.kind === 'PropBinding' && property.name === 'controller') : undefined;
    const fieldProperty = (isFormControl(node.tagName) || node.tagName === 'FieldError') ? node.properties.find((property) => property.kind === 'PropBinding' && property.name === 'field') : undefined;
    const formController = formControllerProperty ? this.next('form_controller') : undefined;
    const fieldPath = fieldProperty ? this.next('field_path') : undefined;
    if (formController && formControllerProperty?.kind === 'PropBinding') {
      this.line(indentLevel, `const ${formController} = ${this.expression(formControllerProperty.expression.text, ctx, scope)};`);
      if (node.tagName === 'Form') {
        this.line(indentLevel, `Object.assign(${attrs}, serverFormAttributes(${formController}, ${renderContext}.requestURL.pathname + ${renderContext}.requestURL.search));`);
        this.line(indentLevel, `${child} += renderCsrfField(${renderContext}.csrfToken) + renderFormReturnField(${renderContext}.requestURL.pathname + ${renderContext}.requestURL.search) + renderMutationField() + renderMethodOverride(${formController}.config.method);`);
      } else if (node.tagName === 'FormError') {
        this.line(indentLevel, `if (${formController}.snapshot.status === 'failure' && typeof ${formController}.snapshot.result === 'string') { ${attrs}.role = ${attrs}.role ?? 'alert'; ${attrs}.tabindex = -1; ${attrs}['data-vx-form-error'] = ''; if (${formController}.snapshot.errors.length === 0 && ${formController}.config.focusErrors !== false) ${attrs}.autofocus = true; ${child} += renderText(${formController}.snapshot.result); } else ${attrs}.hidden = true;`);
      } else if (node.tagName === 'ErrorSummary') {
        this.line(indentLevel, `if (${formController}.snapshot.errors.length > 0) { ${attrs}.role = ${attrs}.role ?? 'alert'; ${attrs}.tabindex = -1; ${attrs}['data-vx-error-summary'] = ''; ${child} += renderErrorSummary(${formController}); } else ${attrs}.hidden = true;`);
      }
    }
    if (fieldPath && fieldProperty?.kind === 'PropBinding') {
      this.line(indentLevel, `const ${fieldPath} = String(${this.expression(fieldProperty.expression.text, ctx, scope)});`);
      const activeForm = scope['$vxForm'];
      if (activeForm) {
        if (node.tagName === 'FieldError') {
          const fieldError = this.next('field_error');
          this.line(indentLevel, `const ${fieldError} = ${activeForm.root}.field(${fieldPath});`);
          this.line(indentLevel, `Object.assign(${attrs}, serverFieldErrorAttributes(${activeForm.root}, ${fieldPath}));`);
          this.line(indentLevel, `if (${fieldError}.errors.length > 0) ${child} += renderText(${fieldError}.errors.map((issue) => issue.message).join(' ')); else ${attrs}.hidden = true;`);
        } else this.line(indentLevel, `Object.assign(${attrs}, serverFieldAttributes(${activeForm.root}, ${fieldPath}, ${JSON.stringify(node.tagName)}));`);
      }
    }
    if (visualNode?.classNames.length) this.line(indentLevel, `${attrs}.class = ${JSON.stringify(visualNode.classNames.join(' '))};`);
    const dynamicStyles = [...(visualNode?.structural?.properties ?? []), ...(visualNode?.semantic?.properties ?? [])].filter((property) => property.mode === 'dynamic');
    if (dynamicStyles.length > 0) {
      this.line(indentLevel, `${attrs}.style = Object.create(null);`);
      for (const property of dynamicStyles) this.line(indentLevel, `${attrs}.style[${JSON.stringify(property.cssName)}] = ${this.visualExpression(property.expression.text, ctx, scope)};`);
    }
    if (node.tagName === 'Checkbox' || node.tagName === 'Radio') this.line(indentLevel, `${attrs}.type = ${JSON.stringify(node.tagName.toLowerCase())};`);
    if (node.isCall && node.callArgument) {
      const property = callProperty(node.tagName);
      const expression = this.expression(node.callArgument.text, ctx, scope);
      if (isTextProperty(node.tagName, property)) this.line(indentLevel, `${child} += renderText(${expression});`);
      else this.line(indentLevel, `${attrs}[${JSON.stringify(property)}] = ${expression};`);
    }
    for (const property of node.properties) {
      if (property.kind !== 'PropBinding' || property.name === 'ref' || (['Form', 'FormError', 'ErrorSummary'].includes(node.tagName) && property.name === 'controller') || ((isFormControl(node.tagName) || node.tagName === 'FieldError') && property.name === 'field')) continue;
      const expression = this.expression(property.expression.text, ctx, scope);
      if (isTextProperty(node.tagName, property.name)) this.line(indentLevel, `${child} += renderText(${expression});`);
      else this.line(indentLevel, `${attrs}[${JSON.stringify(property.name)}] = ${expression};`);
    }
    if (fieldPath && scope['$vxForm'] && (node.tagName === 'Radio' || node.tagName === 'Checkbox')) {
      // The control's own value is only known after its properties: a radio (or a checkbox of a
      // multi-value field) is checked when that value is the selected one, not whenever the field is set.
      this.line(indentLevel, `if (${attrs}.value !== undefined) ${attrs}.checked = serverFieldAttributes(${scope['$vxForm'].root}, ${fieldPath}, ${JSON.stringify(node.tagName)}, ${attrs}.value).checked;`);
    }
    const childScope = node.tagName === 'Form' && formController ? { ...scope, $vxForm: { root: formController } } : scope;
    for (const childNode of node.children) this.walk(childNode, child, indentLevel, ctx, renderContext, content, childScope);
    if (node.forwardTarget) {
      this.line(indentLevel, `Object.assign(${attrs}, ${ctx}.__vxForwarded.attributes ?? {});`);
      this.line(indentLevel, `if (${ctx}.__vxForwarded.className != null) ${attrs}.class = [${attrs}.class, ${ctx}.__vxForwarded.className].filter(Boolean).join(' ');`);
      this.line(indentLevel, `if (${ctx}.__vxForwarded.style && typeof ${ctx}.__vxForwarded.style === 'object') ${attrs}.style = { ...(${attrs}.style ?? {}), ...${ctx}.__vxForwarded.style };`);
    }
    this.line(indentLevel, `${target} += renderElement(${JSON.stringify(tag)}, ${attrs}, ${child}, ${JSON.stringify(sourceId)}, ${JSON.stringify(node.tagName)});`);
  }

  private emitExternal(
    node: WidgetNode,
    sourceId: string,
    target: string,
    indentLevel: number,
    ctx: string,
    renderContext: string,
    content: string,
    scope: ViewBindings
  ): void {
    const componentProperty = node.properties.find((property) => property.kind === 'PropBinding' && property.name === 'component');
    const propsProperty = node.properties.find((property) => property.kind === 'PropBinding' && property.name === 'props');
    const strategyProperty = node.properties.find((property) => property.kind === 'PropBinding' && property.name === 'client');
    const componentName = componentProperty?.expression.text.trim() ?? '';
    const imported = externalImport(this.component, componentName);
    if (!componentProperty || !imported?.external) throw new Error(`External requires a statically imported external component, received '${componentName || '<missing>'}'.`);
    const renderer = this.externalRenderers.get(imported.moduleId);
    if (!renderer) throw new Error(`Missing server renderer for external component '${imported.moduleId}'.`);

    const child = this.next('external_children');
    const attrs = this.next('external_attrs');
    const props = this.next('external_props');
    const strategy = this.next('external_strategy');
    const host = this.next('external_host_html');
    const rendered = this.next('external_server_html');
    const contents = this.next('external_host_contents');
    const visualNode = this.visualNode(node);
    this.line(indentLevel, `let ${child} = '';`);
    this.line(indentLevel, `const ${attrs} = Object.create(null);`);
    this.line(indentLevel, `${attrs}["data-vx-external-framework"] = ${JSON.stringify(imported.external.framework)};`);
    this.line(indentLevel, `${attrs}["data-vx-external-module"] = ${JSON.stringify(imported.external.id)};`);
    this.line(indentLevel, `${attrs}["data-vx-external-ssr"] = "true";`);
    if (visualNode?.classNames.length) this.line(indentLevel, `${attrs}.class = ${JSON.stringify(visualNode.classNames.join(' '))};`);
    const dynamicStyles = [...(visualNode?.structural?.properties ?? []), ...(visualNode?.semantic?.properties ?? [])].filter((property) => property.mode === 'dynamic');
    if (dynamicStyles.length > 0) {
      this.line(indentLevel, `${attrs}.style = Object.create(null);`);
      for (const property of dynamicStyles) this.line(indentLevel, `${attrs}.style[${JSON.stringify(property.cssName)}] = ${this.visualExpression(property.expression.text, ctx, scope)};`);
    }
    for (const childNode of node.children) this.walk(childNode, child, indentLevel, ctx, renderContext, content, scope);
    this.line(indentLevel, `const ${props} = ${propsProperty ? this.expression(propsProperty.expression.text, ctx, scope) : '{}'} ?? {};`);
    this.line(indentLevel, `assertExternalSerializable(${props});`);
    this.line(indentLevel, `const ${strategy} = normalizeExternalIslandStrategy(${strategyProperty ? this.expression(strategyProperty.expression.text, ctx, scope) : '"visible"'});`);
    this.line(indentLevel, `const ${rendered} = await ${renderer}(${props});`);
    this.line(indentLevel, `const ${contents} = ${rendered} === "" ? ${child} : ${rendered};`);
    this.line(indentLevel, `const ${host} = renderElement("div", ${attrs}, ${contents}, ${JSON.stringify(sourceId)}, "External");`);
    this.line(indentLevel, `${target} += renderExternalIsland(${renderContext}, ${JSON.stringify(imported.external.id)}, ${props}, ${host}, ${strategy});`);
  }

  private emitComponent(
    node: WidgetNode,
    sourceId: string,
    imported: ComponentCodegenImport,
    target: string,
    indentLevel: number,
    ctx: string,
    renderContext: string,
    content: string,
    scope: ViewBindings
  ): void {
    const renderer = this.componentRenderers.get(imported.moduleId);
    if (!renderer) throw new Error(`Missing server renderer for component '${imported.moduleId}'.`);
    const props = this.next('props');
    const forwarded = this.next('forwarded');
    const providers = this.next('content');
    const propNames = new Set(imported.contract.props.map((prop) => prop.name));
    this.line(indentLevel, `const ${props} = Object.create(null);`);
    this.line(indentLevel, `const ${forwarded} = { attributes: Object.create(null) };`);
    if (node.isCall && node.callArgument) {
      const targetProp = componentCallProp(imported.contract);
      if (targetProp) this.line(indentLevel, `${props}[${JSON.stringify(targetProp)}] = ${this.expression(node.callArgument.text, ctx, scope)};`);
    }
    for (const property of node.properties) {
      if (property.kind !== 'PropBinding' || property.name === 'ref') continue;
      const expression = this.expression(property.expression.text, ctx, scope);
      if (propNames.has(property.name)) this.line(indentLevel, `${props}[${JSON.stringify(property.name)}] = ${expression};`);
      else if (property.name === 'class') this.line(indentLevel, `${forwarded}.className = ${expression};`);
      else if (property.name === 'style') this.line(indentLevel, `${forwarded}.style = ${expression};`);
      else this.line(indentLevel, `${forwarded}.attributes[${JSON.stringify(property.name)}] = ${expression};`);
    }
    this.emitContentProviders(node, providers, indentLevel, ctx, renderContext, content, scope);
    this.line(indentLevel, `${target} += renderComment(${JSON.stringify(`vx:component:${sourceId}:start`)}) + await ${renderer}(${props}, ${renderContext}, ${providers}, ${ctx}.__vxComponentScope, ${forwarded}) + renderComment(${JSON.stringify(`vx:component:${sourceId}:end`)});`);
  }

  private emitDynamic(
    node: WidgetNode,
    sourceId: string,
    target: string,
    indentLevel: number,
    ctx: string,
    renderContext: string,
    content: string,
    scope: ViewBindings
  ): void {
    const renderer = this.next('dynamic_renderer');
    const props = this.next('dynamic_props');
    const providers = this.next('dynamic_content');
    this.line(indentLevel, `const ${props} = Object.create(null);`);
    for (const property of node.properties) {
      if (property.kind === 'PropBinding' && property.name !== 'ref') {
        this.line(indentLevel, `${props}[${JSON.stringify(property.name)}] = ${this.expression(property.expression.text, ctx, scope)};`);
      }
    }
    this.emitContentProviders(node, providers, indentLevel, ctx, renderContext, content, scope);
    const selected = node.callArgument ? this.expression(node.callArgument.text, ctx, scope) : 'null';
    this.line(indentLevel, `let ${renderer} = ${selected};`);
    this.line(indentLevel, `if (${renderer}?.__vxLazyComponent === true) ${renderer} = await ${renderer}.load();`);
    this.line(indentLevel, `else ${renderer} = await Promise.resolve(${renderer});`);
    this.line(indentLevel, `${renderer} = typeof ${renderer} === 'function' ? ${renderer} : (${renderer}?.createComponent ?? ${renderer}?.default);`);
    this.line(indentLevel, `if (${renderer}) ${target} += renderComment(${JSON.stringify(`vx:dynamic:${sourceId}:start`)}) + await ${renderer}(${props}, ${renderContext}, ${providers}, ${ctx}.__vxComponentScope, {}) + renderComment(${JSON.stringify(`vx:dynamic:${sourceId}:end`)});`);
  }

  private emitContentProviders(
    node: WidgetNode,
    providers: string,
    indentLevel: number,
    ctx: string,
    renderContext: string,
    content: string,
    scope: ViewBindings
  ): void {
    this.line(indentLevel, `const ${providers} = Object.create(null);`);
    const grouped = new Map<string, ViewNode[][]>();
    if (node.children.length > 0) grouped.set('default', [node.children]);
    for (const region of node.contentRegions) {
      const entries = grouped.get(region.name) ?? [];
      entries.push(region.children);
      grouped.set(region.name, entries);
    }
    for (const [name, entries] of grouped) {
      const functions: string[] = [];
      for (const children of entries) {
        const provider = this.next('provider');
        const html = this.next('provider_html');
        functions.push(provider);
        this.line(indentLevel, `const ${provider} = async () => {`);
        this.line(indentLevel + 1, `let ${html} = '';`);
        for (const childNode of children) this.walk(childNode, html, indentLevel + 1, ctx, renderContext, content, scope);
        this.line(indentLevel + 1, `return ${html};`);
        this.line(indentLevel, `};`);
      }
      this.line(indentLevel, `${providers}[${JSON.stringify(name)}] = ${functions.length === 1 ? functions[0] : `[${functions.join(', ')}]`};`);
    }
  }

  private emitIf(node: Extract<ViewNode, { kind: 'IfBlock' }>, sourceId: string, target: string, indentLevel: number, ctx: string, renderContext: string, content: string, scope: ViewBindings): void {
    const branch = this.next('branch');
    this.line(indentLevel, `let ${branch} = '';`);
    node.branches.forEach((entry, index) => {
      const prefix = index === 0 ? 'if' : entry.condition ? 'else if' : 'else';
      if (entry.condition) this.line(indentLevel, `${prefix} (Boolean(${this.expression(entry.condition.text, ctx, scope)})) {`);
      else this.line(indentLevel, `else {`);
      for (const child of entry.children) this.walk(child, branch, indentLevel + 1, ctx, renderContext, content, scope);
      this.line(indentLevel, `}`);
    });
    this.line(indentLevel, `${target} += renderComment(${JSON.stringify(`vx:if:${sourceId}`)}) + ${branch};`);
  }

  private emitWhen(node: Extract<ViewNode, { kind: 'WhenBlock' }>, sourceId: string, target: string, indentLevel: number, ctx: string, renderContext: string, content: string, scope: ViewBindings): void {
    const selection = this.next('selection');
    const branch = this.next('branch');
    const patterns = node.branches.map((entry) => ({
      category: entry.pattern.category,
      text: entry.pattern.text,
      ...(entry.pattern.name ? { name: entry.pattern.name } : {}),
      ...(entry.pattern.binding ? { binding: entry.pattern.binding } : {}),
      ...(entry.pattern.category === 'literal' ? { literal: entry.pattern.literal } : {})
    }));
    const fallback = node.fallback ? `, ${node.branches.length}` : '';
    this.line(indentLevel, `const ${selection} = selectPatternBranch(${this.expression(node.expression.text, ctx, scope)}, ${JSON.stringify(patterns)}${fallback});`);
    this.line(indentLevel, `let ${branch} = '';`);
    this.line(indentLevel, `switch (${selection}?.key) {`);
    node.branches.forEach((entry, index) => {
      this.line(indentLevel + 1, `case ${index}: {`);
      const branchScope = entry.pattern.binding
        ? { ...scope, [entry.pattern.binding]: { root: selection, path: ['value'] } }
        : scope;
      for (const child of entry.children) this.walk(child, branch, indentLevel + 2, ctx, renderContext, content, branchScope);
      this.line(indentLevel + 2, `break;`);
      this.line(indentLevel + 1, `}`);
    });
    if (node.fallback) {
      this.line(indentLevel + 1, `case ${node.branches.length}: {`);
      for (const child of node.fallback) this.walk(child, branch, indentLevel + 2, ctx, renderContext, content, scope);
      this.line(indentLevel + 2, `break;`);
      this.line(indentLevel + 1, `}`);
    }
    this.line(indentLevel, `}`);
    this.line(indentLevel, `${target} += renderComment(${JSON.stringify(`vx:when:${sourceId}`)}) + ${branch};`);
  }

  private emitCollection(node: Extract<ViewNode, { kind: 'KeyedCollection' }>, sourceId: string, target: string, indentLevel: number, ctx: string, renderContext: string, content: string, scope: ViewBindings): void {
    const item = this.next('item');
    const index = this.next('index');
    const itemHtml = this.next('item_html');
    // Walk the item before its fallbacks, as in DomEmitter, so nested nodes
    // receive the same source IDs regardless of the active collection branch.
    const renderItem = this.next('render_item');
    const itemScope: ViewBindings = {
      ...scope,
      [node.itemName]: { root: item },
      ...(node.indexName ? { [node.indexName]: { root: index } } : {})
    };
    this.line(indentLevel, `const ${renderItem} = async (${item}, ${index}) => {`);
    this.line(indentLevel + 1, `let ${itemHtml} = '';`);
    for (const child of node.children) this.walk(child, itemHtml, indentLevel + 1, ctx, renderContext, content, itemScope);
    this.line(indentLevel + 1, `return ${itemHtml};`);
    this.line(indentLevel, `};`);
    const fallbacks: string[] = [];
    for (const fallback of node.fallbacks) {
      const renderer = this.next(`${fallback.branch}_fallback`);
      const html = this.next(`${fallback.branch}_html`);
      const binding = fallback.binding ?? '__vxError';
      const params = fallback.branch === 'error' ? binding : '';
      const fallbackScope = fallback.branch === 'error' && fallback.binding ? { ...scope, [fallback.binding]: { root: binding } } : scope;
      this.line(indentLevel, `const ${renderer} = async (${params}) => {`);
      this.line(indentLevel + 1, `let ${html} = '';`);
      for (const child of fallback.children) this.walk(child, html, indentLevel + 1, ctx, renderContext, content, fallbackScope);
      this.line(indentLevel + 1, `return ${html};`);
      this.line(indentLevel, `};`);
      fallbacks.push(`${fallback.branch}: ${renderer}`);
    }
    this.line(indentLevel, `${target} += renderComment(${JSON.stringify(`vx:collection:${sourceId}`)}) + await renderCollection(${renderContext}, ${JSON.stringify(sourceId)}, ${this.expression(node.collection.text, ctx, scope)}, ${renderItem}, { ${fallbacks.join(', ')} });`);
  }

  private expression(source: string, ctx: string, scope: ViewBindings): string {
    const bindings = new Map<string, JavaScriptBinding>();
    for (const name of this.symbols.plain) bindings.set(name, { root: ctx, path: [name] });
    for (const [name, binding] of Object.entries(scope)) bindings.set(name, binding);
    return lowerExpression(expandInterpolatedExpression(source).source, { bindings });
  }

  private visualExpression(source: string, ctx: string, scope: ViewBindings): string {
    const known = new Set([...this.symbols.plain, ...Object.keys(scope)]);
    return this.expression(normalizeVisualExpression(source, known), ctx, scope);
  }

  private visualNode(widget: WidgetNode): VisualResolvedNode | undefined {
    return this.visual?.nodes.find((node) => node.widget === widget);
  }

  private line(indentLevel: number, text: string): void {
    this.code += `${'  '.repeat(indentLevel)}${text}\n`;
  }

  private next(prefix: string): string {
    return `__vx_${prefix}_${this.id++}`;
  }

  private nextSourceId(node: ViewNode): string {
    return `${this.component?.contract.id ?? 'vx'}:vxv-${node.span.start.offset}-${this.sourceId++}`;
  }
}

function isFormControl(widgetName: string): boolean {
  return FORM_CONTROL_WIDGETS.has(widgetName);
}

function getPrimitiveTag(widgetName: string, semanticRole?: string): string {
  if (semanticRole === 'title') return 'h1';
  if (semanticRole === 'subtitle') return 'p';
  if (semanticRole === 'code') return 'code';
  return PRIMITIVE_NATIVE_ELEMENTS[widgetName] ?? 'div';
}

function callProperty(widgetName: string): string {
  return PRIMITIVE_CALL_PROPERTIES[widgetName] ?? 'text';
}

function isTextProperty(widgetName: string, property: string): boolean {
  return property === 'text' || (property === 'label' && widgetName === 'Button') || (property === 'value' && widgetName === 'TextArea');
}
