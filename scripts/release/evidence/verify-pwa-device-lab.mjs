import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readJson, requireFile, sha256, verifyJsonIntegrity, verifyReleaseBinding } from './common.mjs';

const evidence=readJson('release/evidence/pwa-native-installation.json');
const policy=readJson('release/evidence/pwa-native-installation-policy.json');
if (evidence.schema !== 'vx.pwa-native-installation-evidence' || evidence.version !== 1 || evidence.status !== 'complete') throw new Error('VX_PWA_DEVICE_LAB_EVIDENCE_INCOMPLETE: native installation evidence is not complete.');
verifyJsonIntegrity(evidence,'VX_PWA_DEVICE_LAB_EVIDENCE_INVALID');
verifyReleaseBinding(evidence,'VX_PWA_DEVICE_LAB_EVIDENCE_STALE');
const expected=new Set(policy.requiredSurfaces);
const seen=new Set();
for (const result of evidence.results ?? []) {
  if (!expected.has(result.surface) || seen.has(result.surface)) throw new Error(`VX_PWA_DEVICE_LAB_EVIDENCE_INVALID: invalid or duplicate surface '${result.surface}'.`);
  seen.add(result.surface);
  if (result.status !== 'passed') throw new Error(`VX_PWA_DEVICE_LAB_EVIDENCE_FAILED: '${result.surface}' did not pass.`);
  if (!result.device || !result.osVersion || !result.browserVersion || !result.operator || !result.observedAt) throw new Error(`VX_PWA_DEVICE_LAB_EVIDENCE_INVALID: '${result.surface}' metadata is incomplete.`);
  const checks=new Set((result.checks ?? []).filter((entry)=>entry.status==='passed').map((entry)=>entry.id));
  for (const id of policy.requiredChecks) if (!checks.has(id)) throw new Error(`VX_PWA_DEVICE_LAB_EVIDENCE_INVALID: '${result.surface}' is missing passed check '${id}'.`);
  for (const attachment of result.attachments ?? []) {
    if (!attachment.path || !/^[a-f0-9]{64}$/u.test(attachment.sha256 ?? '')) throw new Error(`VX_PWA_DEVICE_LAB_EVIDENCE_INVALID: '${result.surface}' has invalid attachment metadata.`);
    const path=requireFile(attachment.path,'VX_PWA_DEVICE_LAB_EVIDENCE_MISSING_ATTACHMENT');
    const actual=sha256(readFileSync(path));
    if (actual !== attachment.sha256) throw new Error(`VX_PWA_DEVICE_LAB_EVIDENCE_TAMPERED: attachment '${attachment.path}' digest mismatch.`);
  }
}
for (const surface of expected) if (!seen.has(surface)) throw new Error(`VX_PWA_DEVICE_LAB_EVIDENCE_INCOMPLETE: missing required surface '${surface}'.`);
console.log(`VX PWA native device-lab evidence verified for ${seen.size} required surfaces.`);
