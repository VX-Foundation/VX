import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importVxDesignSystemIR } from '@vx-foundation/design-system-providers';
import {
  createDesignSystemAttestation, createDesignSystemImportCacheKey, createDesignSystemLockfile,
  designSystemSourceIntegrity, parseDesignSystemLockfile, readDesignSystemImportCache,
  signDesignSystemAttestation, verifyDesignSystemAttestation, verifyDesignSystemSupplyChain,
  writeDesignSystemImportCache, writeDesignSystemLockfile
} from '../src/index.js';

const source = (color = '#3366ff') => JSON.stringify({ schema: 'https://vx.veellv.tech/schemas/design-system/v1', schemaVersion: 1, name: 'secure', version: '1.0.0', tokens: { 'color.brand': { kind: 'color', value: color } } });
const result = (text = source()) => importVxDesignSystemIR(text, { name: 'secure', version: '1.0.0', source: 'design.json' });

describe('design-system supply-chain security', () => {
  it('binds source bytes, pipeline, identity, and semantic revision', () => {
    const first = createDesignSystemAttestation({ sourcePath: 'design.json', source: source(), result: result() });
    const secondText = source('#2244dd');
    const second = createDesignSystemAttestation({ sourcePath: 'design.json', source: secondText, result: result(secondText) });
    expect(first.sourceIntegrity).not.toBe(second.sourceIntegrity);
    expect(first.revision).not.toBe(second.revision);
    expect(first.provider.pipelineVersion).toBe(1);
  });

  it('signs and verifies Ed25519 attestations', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const payload = createDesignSystemAttestation({ sourcePath: 'design.json', source: source(), result: result() });
    const signed = signDesignSystemAttestation(payload, { signer: 'org:design', privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
    expect(verifyDesignSystemAttestation(signed, publicKey.export({ type: 'spki', format: 'pem' }))).toBe(true);
    expect(verifyDesignSystemAttestation({ ...signed, revision: result(source('#000')).revision }, publicKey.export({ type: 'spki', format: 'pem' }))).toBe(false);
  });

  it('fails closed on source or semantic drift from a frozen lock', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-design-lock-'));
    const text = source(); writeFileSync(join(root, 'design.json'), text);
    const current = result(text); const attestation = createDesignSystemAttestation({ sourcePath: 'design.json', source: text, result: current });
    writeDesignSystemLockfile(root, createDesignSystemLockfile([{ path: 'design.json', configuredFormat: 'vx-ir', attestation }]));
    expect(verifyDesignSystemSupplyChain({ root, sourcePath: 'design.json', configuredFormat: 'vx-ir', source: text, result: current, policy: { frozenLockfile: true } }).locked).toBe(true);
    const changed = source('#000');
    expect(() => verifyDesignSystemSupplyChain({ root, sourcePath: 'design.json', configuredFormat: 'vx-ir', source: changed, result: result(changed), policy: { frozenLockfile: true } })).toThrow(/VX_DESIGN_LOCK_MISMATCH/);
  });

  it('requires an allowed signer and own-property trust root', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-design-sign-')); const text = source(); writeFileSync(join(root, 'design.json'), text); const current = result(text);
    const { privateKey, publicKey } = generateKeyPairSync('ed25519'); const payload = createDesignSystemAttestation({ sourcePath: 'design.json', source: text, result: current });
    const signed = signDesignSystemAttestation(payload, { signer: 'org:design', privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
    writeDesignSystemLockfile(root, createDesignSystemLockfile([{ path: 'design.json', configuredFormat: 'vx-ir', attestation: signed }]));
    const key = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    expect(verifyDesignSystemSupplyChain({ root, sourcePath: 'design.json', configuredFormat: 'vx-ir', source: text, result: current, policy: { requireSignatures: true, allowedSigners: ['org:design'], publicKeys: { 'org:design': key } } }).signed).toBe(true);
    expect(() => verifyDesignSystemSupplyChain({ root, sourcePath: 'design.json', configuredFormat: 'vx-ir', source: text, result: current, policy: { requireSignatures: true, allowedSigners: ['other'], publicKeys: { 'org:design': key } } })).toThrow(/SIGNER_DENIED/);
    const inherited = Object.create({ 'org:design': key }) as Record<string,string>;
    expect(() => verifyDesignSystemSupplyChain({ root, sourcePath: 'design.json', configuredFormat: 'vx-ir', source: text, result: current, policy: { requireSignatures: true, publicKeys: inherited } })).toThrow(/plain object prototype/);
  });

  it('rejects duplicate/unknown lock fields and symlink write targets', () => {
    expect(() => parseDesignSystemLockfile('{"schema":"x","schema":"y","lockVersion":1,"entries":{}}')).toThrow(/duplicate/i);
    const root = mkdtempSync(join(tmpdir(), 'vx-design-symlink-')); const outside = mkdtempSync(join(tmpdir(), 'vx-design-outside-')); mkdirSync(join(root, 'locks')); symlinkSync(outside, join(root, 'locks', 'escape'));
    const attestation = createDesignSystemAttestation({ sourcePath: 'design.json', source: source(), result: result() });
    expect(() => writeDesignSystemLockfile(root, createDesignSystemLockfile([{ path: 'design.json', configuredFormat: 'vx-ir', attestation }]), 'locks/escape/vx.design.lock.json')).toThrow(/symlink|outside|escape/i);
  });

  it('uses a content-addressed cache but revalidates semantic revision on read', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-design-cache-')); const text = source(); const current = result(text);
    const key = createDesignSystemImportCacheKey({ sourceIntegrity: designSystemSourceIntegrity(text), configuredFormat: 'vx-ir', name: 'secure', version: '1.0.0', providerOptions: { format: 'vx-ir' }, pipelineVersion: 1 });
    const path = writeDesignSystemImportCache(root, key, current);
    expect(readDesignSystemImportCache(root, key)?.revision).toBe(current.revision);
    const tampered = readFileSync(path, 'utf8').replace(current.revision, result(source('#000')).revision); writeFileSync(path, tampered);
    expect(readDesignSystemImportCache(root, key)).toBeUndefined();
  });
});
