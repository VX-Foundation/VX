import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { importVxDesignSystemIR, DesignSystemProviderSession, watchDesignSystemFile } from '../packages/design-system-providers/dist/index.js';
import { verifyDesignSystemAssets } from '../packages/design-system-security/dist/index.js';
import { loadDesignSystemProviderWithSource } from '../packages/core/dist/design-system-provider.js';
import { applyOrganizationPolicy, validateOrganizationPolicy } from '../packages/governance/dist/index.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sri = (bytes, algorithm = 'sha256') => `${algorithm}-${createHash(algorithm).update(bytes).digest('base64')}`;
const vxIr = (color = '#3366ff') => JSON.stringify({
  schema: 'https://vx.veellv.tech/schemas/design-system/v1', schemaVersion: 1, name: 'runtime-integrity', version: '1.0.0',
  tokens: { 'color.brand': { kind: 'color', value: color } }
});

// Provider notifications are serial and observe an already committed session state.
{
  const events = [];
  let active = 0;
  let maxActive = 0;
  const session = new DesignSystemProviderSession({
    async onUpdate(update) {
      active += 1; maxActive = Math.max(maxActive, active);
      events.push(`start:${update.current.revision}`);
      await sleep(update.current.revision === 'r1' ? 30 : 5);
      events.push(`end:${update.current.revision}`);
      active -= 1;
    }
  });
  const result = (revision, color) => ({ metadata: { id:'test', format:'vx-ir', deterministic:true, pipelineVersion:1 }, system: JSON.parse(vxIr(color)), mappings:[], revision, warnings:[] });
  await Promise.all([session.publish(result('r1','#111111')), session.publish(result('r2','#222222'))]);
  assert.equal(maxActive, 1);
  assert.deepEqual(events, ['start:r1','end:r1','start:r2','end:r2']);
  assert.equal(session.current?.revision, 'r2');
  session.close();
}

// Failed apply does not advance the session commit marker.
{
  const first = { metadata:{id:'test',format:'vx-ir',deterministic:true,pipelineVersion:1}, system:JSON.parse(vxIr('#111111')), mappings:[], revision:'ok', warnings:[] };
  const second = { metadata:{id:'test',format:'vx-ir',deterministic:true,pipelineVersion:1}, system:JSON.parse(vxIr('#222222')), mappings:[], revision:'fail', warnings:[] };
  const session = new DesignSystemProviderSession({ onUpdate(update) { if (update.current.revision === 'fail') throw new Error('apply failed'); } });
  await session.publish(first);
  await assert.rejects(() => session.publish(second), /apply failed/);
  assert.equal(session.current?.revision, 'ok');
  session.close();
}

// File hot reload discards an older async import that finishes after a newer generation.
{
  const root = mkdtempSync(join(tmpdir(), 'vx-p2-watch-order-'));
  const path = join(root, 'design.json');
  writeFileSync(path, vxIr('#000001'));
  const published = [];
  const watcher = await watchDesignSystemFile({
    root, path: 'design.json', debounceMs: 10,
    async import(source) {
      if (source.includes('#111111')) await sleep(80);
      if (source.includes('#222222')) await sleep(5);
      return importVxDesignSystemIR(source, { name:'runtime-integrity', version:'1.0.0', source:'design.json' });
    },
    onUpdate(update) { published.push(update.current.system.tokens['color.brand'].value); }
  });
  writeFileSync(path, vxIr('#111111'));
  const slow = watcher.reload();
  await sleep(5);
  writeFileSync(path, vxIr('#222222'));
  const fast = watcher.reload();
  await Promise.all([slow, fast]);
  assert.equal(watcher.session.current?.system.tokens['color.brand'].value, '#222222');
  assert.equal(published.at(-1), '#222222');
  assert(!published.includes('#111111'));
  watcher.close();
}

// Hot reload uses no-follow FD reads; replacing the watched file with a symlink is fail-closed.
{
  const root = mkdtempSync(join(tmpdir(), 'vx-p2-watch-symlink-'));
  const outside = mkdtempSync(join(tmpdir(), 'vx-p2-watch-outside-'));
  writeFileSync(join(root, 'design.json'), vxIr('#111111'));
  writeFileSync(join(outside, 'evil.json'), vxIr('#ff0000'));
  const errors = [];
  const watcher = await watchDesignSystemFile({
    root, path:'design.json', import:(source)=>importVxDesignSystemIR(source,{name:'runtime-integrity',version:'1.0.0',source:'design.json'}),
    onUpdate(){}, onError(error){ errors.push(error.message); }
  });
  const before = watcher.session.current?.revision;
  unlinkSync(join(root, 'design.json'));
  symlinkSync(join(outside, 'evil.json'), join(root, 'design.json'));
  await watcher.reload();
  assert.equal(watcher.session.current?.revision, before);
  assert(errors.some((message) => /non-symlink|symlink/i.test(message)));
  watcher.close();
}

// Declared asset SRI is enforced against real project bytes, and strict policy can require SRI.
{
  const root = mkdtempSync(join(tmpdir(), 'vx-p2-assets-'));
  mkdirSync(join(root, 'assets'));
  const original = Buffer.from('safe-logo-bytes');
  writeFileSync(join(root, 'assets/logo.bin'), original);
  const system = {
    schema:'https://vx.veellv.tech/schemas/design-system/v1', schemaVersion:1, name:'assets', version:'1.0.0', tokens:{},
    assets:{ logo:{kind:'image',source:{kind:'project',path:'assets/logo.bin'},integrity:sri(original)} }
  };
  const verified = verifyDesignSystemAssets({ root, system, policy:{requireAssetIntegrity:true} });
  assert.equal(verified[0]?.bytes, original.byteLength);
  writeFileSync(join(root, 'assets/logo.bin'), Buffer.from('tampered-logo'));
  assert.throws(() => verifyDesignSystemAssets({ root, system }), /ASSET_INTEGRITY_MISMATCH/);
  const noPin = { ...system, assets:{logo:{kind:'image',source:{kind:'project',path:'assets/logo.bin'}}} };
  assert.throws(() => verifyDesignSystemAssets({root,system:noPin,policy:{requireAssetIntegrity:true}}), /ASSET_INTEGRITY_REQUIRED/);
}

// Package assets are resolved within their package root and verified by the same SRI contract.
{
  const root = mkdtempSync(join(tmpdir(), 'vx-p2-package-assets-'));
  const pkg = join(root, 'node_modules/@acme/assets');
  mkdirSync(join(pkg, 'fonts'), { recursive:true });
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({name:'@acme/assets',version:'1.0.0',main:'index.js'}));
  writeFileSync(join(pkg, 'index.js'), 'export default 1;');
  const bytes = Buffer.from('font-bytes');
  writeFileSync(join(pkg, 'fonts/font.woff2'), bytes);
  const system = {schema:'https://vx.veellv.tech/schemas/design-system/v1',schemaVersion:1,name:'pkg',version:'1.0.0',tokens:{},assets:{font:{kind:'font',source:{kind:'package',package:'@acme/assets',path:'fonts/font.woff2'},integrity:sri(bytes)}}};
  assert.equal(verifyDesignSystemAssets({root,system,policy:{requireAssetIntegrity:true}})[0]?.sourceKind, 'package');
}

// Core provider loading enforces asset integrity before returning the design system.
{
  const root = mkdtempSync(join(tmpdir(), 'vx-p2-core-assets-'));
  mkdirSync(join(root,'assets'));
  const bytes = Buffer.from('core-asset');
  writeFileSync(join(root,'assets/logo.bin'), bytes);
  const source = JSON.stringify({schema:'https://vx.veellv.tech/schemas/design-system/v1',schemaVersion:1,name:'core-assets',version:'1.0.0',tokens:{'color.brand':{kind:'color',value:'#3366ff'}},assets:{logo:{kind:'image',source:{kind:'project',path:'assets/logo.bin'},integrity:sri(bytes)}}});
  writeFileSync(join(root,'design.json'), source);
  const config={format:'vx-ir',path:'design.json',name:'core-assets',version:'1.0.0'};
  await loadDesignSystemProviderWithSource(root,config,{requireAssetIntegrity:true},{verifySupplyChain:false,cacheMode:'bypass'});
  writeFileSync(join(root,'assets/logo.bin'), Buffer.from('core-asset-tampered'));
  await assert.rejects(()=>loadDesignSystemProviderWithSource(root,config,{requireAssetIntegrity:true},{verifySupplyChain:false,cacheMode:'bypass'}),/ASSET_INTEGRITY_MISMATCH/);
}

// Enterprise profiles force asset integrity, while baseline may opt in centrally.
{
  const strictApplied = applyOrganizationPolicy({ governance:{ policy:{profile:'strict'}, trustStore:{}, reference:{policyFile:'policy.json',trustStoreFile:'trust.json',required:true,source:'project'}, fingerprint:'sha256-test' } });
  assert.equal(strictApplied.designSystems.requireAssetIntegrity, true);
  const validated = validateOrganizationPolicy({schema:'https://vx.veellv.tech/schemas/organization-policy/v1',policyVersion:1,organization:'acme',profile:'baseline',designSystems:{requireAssetIntegrity:true},signer:'root',signatureAlgorithm:'ed25519',signature:Buffer.alloc(64).toString('base64')});
  assert.equal(validated.designSystems?.requireAssetIntegrity, true);
  assert.throws(()=>validateOrganizationPolicy({schema:'https://vx.veellv.tech/schemas/organization-policy/v1',policyVersion:1,organization:'acme',profile:'strict',designSystems:{requireAssetIntegrity:false},signer:'root',signatureAlgorithm:'ed25519',signature:Buffer.alloc(64).toString('base64')}),/asset-integrity/);
}

console.log('VX Design System P2 runtime integrity + hot-reload atomicity verification passed.');
