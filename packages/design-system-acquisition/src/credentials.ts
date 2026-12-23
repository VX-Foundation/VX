import type { DesignSystemRemoteCredentialConfig, DesignSystemRemoteSourceConfig } from '@vx-foundation/types';
import type { RemoteAcquisitionEnvironment } from './types.js';

export function buildRemoteCredentialHeaders(remote: DesignSystemRemoteSourceConfig, env: RemoteAcquisitionEnvironment): Readonly<Record<string,string>> {
  if (remote.kind === 'figma') {
    const secret = readSecret(remote.credentialEnv, env);
    return Object.freeze(remote.authentication === 'bearer' ? { Authorization: `Bearer ${secret}` } : { 'X-Figma-Token': secret });
  }
  if (!remote.credential) return Object.freeze({});
  return Object.freeze(headersForCredential(remote.credential, env));
}
function headersForCredential(credential: DesignSystemRemoteCredentialConfig, env: RemoteAcquisitionEnvironment): Record<string,string> {
  const secret = readSecret(credential.env, env);
  return credential.type === 'bearer' ? { Authorization: `Bearer ${secret}` } : { [credential.header]: secret };
}
function readSecret(name: string, env: RemoteAcquisitionEnvironment): string {
  const value = Object.prototype.hasOwnProperty.call(env, name) ? env[name] : undefined;
  if (typeof value !== 'string' || !value || value.length > 16_384 || /[\0\r\n]/u.test(value)) throw new Error(`VX_DESIGN_REMOTE_CREDENTIAL_MISSING: Environment credential '${name}' is missing or invalid.`);
  return value;
}
