import type { DesignComponentMappingIR, DesignSystemIR } from '@vx-foundation/types';
import { parseDesignSystemIR } from './validate.js';

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$/u;
const SAFE_FIELD = /^[A-Za-z_$][A-Za-z0-9_$.-]{0,127}$/u;
const MAX_MAPPINGS = 1024;

export function validateDesignComponentMappings(
  systemInput: DesignSystemIR,
  mappingsInput: readonly DesignComponentMappingIR[] = []
): readonly Readonly<DesignComponentMappingIR>[] {
  const system = parseDesignSystemIR(systemInput);
  if (!Array.isArray(mappingsInput)) throw new TypeError('VX design component mappings must be an array.');
  if (mappingsInput.length > MAX_MAPPINGS) throw new Error(`VX design component mappings exceed ${MAX_MAPPINGS} entries.`);
  const sources = new Set<string>();
  return Object.freeze(mappingsInput.map((mapping, index) => {
    if (!isPlainRecord(mapping)) throw new TypeError(`VX design component mapping ${index} must be a plain object.`);
    rejectUnknown(mapping, new Set(['source', 'component', 'props', 'events', 'slots']), `mapping ${index}`);
    const source = mapping['source'];
    const component = mapping['component'];
    if (typeof source !== 'string' || !SAFE_ID.test(source)) throw new TypeError(`VX design component mapping ${index} has an invalid source identity.`);
    if (sources.has(source)) throw new Error(`VX design component source '${source}' is mapped more than once.`);
    sources.add(source);
    if (typeof component !== 'string' || !Object.prototype.hasOwnProperty.call(system.components ?? {}, component)) {
      throw new Error(`VX design component mapping '${source}' targets unknown component '${String(component)}'.`);
    }
    const contract = system.components![component]!;
    const props = validateFieldMap(mapping['props'], contract.props ?? {}, 'prop', source);
    const events = validateFieldMap(mapping['events'], contract.events ?? {}, 'event', source);
    const slots = validateFieldMap(mapping['slots'], contract.slots ?? {}, 'slot', source);
    return Object.freeze({ source, component, ...(props ? { props } : {}), ...(events ? { events } : {}), ...(slots ? { slots } : {}) });
  }));
}

function validateFieldMap(
  input: unknown,
  target: Readonly<Record<string, unknown>>,
  label: string,
  source: string
): Readonly<Record<string, string>> | undefined {
  if (input === undefined) return undefined;
  if (!isPlainRecord(input)) throw new TypeError(`VX design component mapping '${source}' ${label}s must be a plain object.`);
  const entries = Object.entries(input);
  if (entries.length > 128) throw new Error(`VX design component mapping '${source}' exceeds 128 ${label} mappings.`);
  const output: Record<string, string> = Object.create(null) as Record<string, string>;
  const targets = new Set<string>();
  for (const [external, internal] of entries) {
    if (!SAFE_FIELD.test(external) || typeof internal !== 'string' || !SAFE_FIELD.test(internal)) throw new TypeError(`VX design component mapping '${source}' contains an invalid ${label} mapping.`);
    if (!Object.prototype.hasOwnProperty.call(target, internal)) throw new Error(`VX design component mapping '${source}' targets unknown ${label} '${internal}'.`);
    if (targets.has(internal)) throw new Error(`VX design component mapping '${source}' maps multiple external ${label}s to '${internal}'.`);
    targets.add(internal); output[external] = internal;
  }
  return Object.freeze(output);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return Object.values(Object.getOwnPropertyDescriptors(value)).every((descriptor) => !descriptor.get && !descriptor.set);
}
function rejectUnknown(value: Record<string, unknown>, allowed: ReadonlySet<string>, label: string): void {
  for (const key of Object.keys(value)) if (!allowed.has(key)) throw new Error(`Unknown VX design ${label} field '${key}'.`);
}
