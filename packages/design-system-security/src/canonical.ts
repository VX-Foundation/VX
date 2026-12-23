import { canonicalizeDesignSystemValue } from '@vx-foundation/design-system';
import type { DesignSystemAttestationPayload } from './types.js';

export function canonicalizeDesignSystemAttestation(value: DesignSystemAttestationPayload): string {
  return canonicalizeDesignSystemValue(value);
}
