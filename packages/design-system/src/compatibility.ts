import type { DesignComponentContractIR, DesignSystemDiagnostic } from '@vx-foundation/types';

export function validateDesignComponentCompatibility(
  required: Readonly<DesignComponentContractIR>,
  provided: Readonly<DesignComponentContractIR>,
  path = '$.component'
): DesignSystemDiagnostic[] {
  const diagnostics: DesignSystemDiagnostic[] = [];
  if (required.widget !== provided.widget) push(diagnostics, path, `Expected widget '${required.widget}', received '${provided.widget}'.`);
  for (const [name, contract] of Object.entries(required.props ?? {})) {
    const actual = provided.props?.[name];
    if (!actual) {
      if (contract.required) push(diagnostics, `${path}.props.${name}`, `Required prop '${name}' is missing.`);
      continue;
    }
    if (contract.type !== 'unknown' && actual.type !== 'unknown' && contract.type !== actual.type) push(diagnostics, `${path}.props.${name}.type`, `Expected prop type '${contract.type}', received '${actual.type}'.`);
    if (contract.required && !actual.required) push(diagnostics, `${path}.props.${name}.required`, `Prop '${name}' must remain required.`);
    for (const value of contract.values ?? []) if (!(actual.values ?? []).includes(value)) push(diagnostics, `${path}.props.${name}.values`, `Required enum value '${value}' is missing.`);
    for (const kind of contract.tokenKinds ?? []) if (!(actual.tokenKinds ?? []).includes(kind)) push(diagnostics, `${path}.props.${name}.tokenKinds`, `Required token kind '${kind}' is missing.`);
  }
  for (const [name, contract] of Object.entries(required.events ?? {})) {
    const actual = provided.events?.[name];
    if (!actual) { push(diagnostics, `${path}.events.${name}`, `Required event '${name}' is missing.`); continue; }
    if (contract.payload !== undefined && actual.payload !== contract.payload) push(diagnostics, `${path}.events.${name}.payload`, `Event '${name}' must preserve payload contract '${contract.payload}'.`);
    if (contract.cancelable !== undefined && actual.cancelable !== contract.cancelable) push(diagnostics, `${path}.events.${name}.cancelable`, `Event '${name}' must preserve cancelable=${String(contract.cancelable)}.`);
  }
  for (const [name, slot] of Object.entries(required.slots ?? {})) {
    const actual = provided.slots?.[name];
    if (slot.required && !actual) push(diagnostics, `${path}.slots.${name}`, `Required slot '${name}' is missing.`);
    else if (actual && slot.multiple === true && actual.multiple !== true) push(diagnostics, `${path}.slots.${name}.multiple`, `Slot '${name}' must support multiple children.`);
  }
  for (const part of required.parts ?? []) if (!(provided.parts ?? []).includes(part)) push(diagnostics, `${path}.parts`, `Required visual part '${part}' is missing.`);
  for (const state of required.states ?? []) if (!(provided.states ?? []).includes(state)) push(diagnostics, `${path}.states`, `Required state '${state}' is missing.`);
  if (required.accessibility?.accessibleName === 'required' && provided.accessibility?.accessibleName !== 'required') push(diagnostics, `${path}.accessibility.accessibleName`, 'Accessible-name requirement cannot be weakened.');
  if (required.accessibility?.role && provided.accessibility?.role !== required.accessibility.role) push(diagnostics, `${path}.accessibility.role`, `Required accessibility role '${required.accessibility.role}' is not preserved.`);
  if (required.accessibility?.focus && provided.accessibility?.focus !== required.accessibility.focus) push(diagnostics, `${path}.accessibility.focus`, `Required focus contract '${required.accessibility.focus}' is not preserved.`);
  for (const keyboard of required.accessibility?.keyboard ?? []) if (!(provided.accessibility?.keyboard ?? []).includes(keyboard)) push(diagnostics, `${path}.accessibility.keyboard`, `Required keyboard interaction '${keyboard}' is missing.`);
  return diagnostics;
}

function push(diagnostics: DesignSystemDiagnostic[], path: string, message: string): void {
  diagnostics.push({ code: 'VX_DESIGN_COMPONENT_INVALID', severity: 'error', path, message });
}
