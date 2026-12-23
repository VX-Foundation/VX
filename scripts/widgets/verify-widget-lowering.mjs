import assert from 'node:assert/strict';
import { WIDGET_REGISTRY } from '../../packages/widgets/dist/index.js';
import { parse } from '../../packages/language/dist/index.js';
import { analyze, lower } from '../../packages/compiler/dist/core.js';

const semanticFailures = [];
for (const [name, definition] of Object.entries(WIDGET_REGISTRY)) {
  if (name === 'External') {
    assert.equal(definition.category, 'interop', 'External must remain in the interop widget category.');
    assert.equal(definition.nativeElement, 'div', 'External must lower through a VX-owned <div> host.');
    for (const property of ['component', 'props', 'client']) {
      assert(definition.properties.some((entry) => entry.name === property), `External must expose the ${property} contract.`);
    }
    continue;
  }
  const selectedProperties = definition.properties
    .filter((property) => property.required && !property.event && property.name !== definition.callProperty);
  const accessibleProperty = definition.properties.find((property) =>
    ['label', 'ariaLabel', 'alt', 'title'].includes(property.name) && property.name !== definition.callProperty
  );
  if (accessibleProperty && !selectedProperties.some((property) => property.name === accessibleProperty.name)) {
    selectedProperties.push(accessibleProperty);
  }
  const properties = selectedProperties
    .map((property) => `    ${property.name}: ${exampleValue(property.type)}`)
    .join('\n');
  const call = definition.callProperty ? '("vx")' : '';
  const source = `#view\n  ${name}${call} {${properties ? `\n${properties}\n  ` : ''}}\n#end view\n`;
  const parsed = parse(source, `/widget-conformance/${name}.vx`);
  assert.equal(
    parsed.diagnostics.filter((diagnostic) => diagnostic.severity === 'error').length,
    0,
    `${name} must parse as a native widget.`
  );
  const analysis = analyze(parsed.ast);
  if (analysis.diagnostics.length > 0) {
    semanticFailures.push(`${name}: ${analysis.diagnostics.map((diagnostic) => `[${diagnostic.code}] ${diagnostic.message}`).join(' | ')}`);
  }
  const output = lower(parsed.ast, analysis.graph, analysis.visual, analysis.data);
  assert.match(output.clientCode, new RegExp(`markWidget\\([^;]+, "${escapeRegex(name)}"`), `${name} must preserve its client widget identity.`);
  assert.match(output.clientCode, new RegExp(`claimHydrationElement\\([^;]+, "${escapeRegex(definition.nativeElement)}"\\)`), `${name} must lower to <${definition.nativeElement}> on the client.`);
  assert.match(output.serverCode, new RegExp(`renderElement\\("${escapeRegex(definition.nativeElement)}"[^;]+"${escapeRegex(name)}"\\)`), `${name} must lower to <${definition.nativeElement}> in SSR.`);
}

assert.deepEqual(semanticFailures, [], `Widgets must analyze without diagnostics:\n${semanticFailures.join('\n')}`);

console.log(`VX widget lowering verified for ${Object.keys(WIDGET_REGISTRY).length} canonical widgets with zero diagnostics (External boundary covered by verify:interop).`);

function exampleValue(type) {
  if (/^List</.test(type)) return '[]';
  if (type === 'Bool') return 'true';
  if (type === 'Int' || type === 'Float') return '1';
  return '"vx"';
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
