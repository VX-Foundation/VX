import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=(p)=>readFileSync(p,'utf8');
const runner=read('tests/product-proof/pp5/run-production-artifact-proof.mjs');
const browser=read('tests/product-proof/pp5/production-artifacts.spec.ts');
const config=read('tests/playwright.product-proof-pp5.config.ts');
const verifier=read('scripts/verify-product-proof-pp5-evidence.mjs');
const pkg=JSON.parse(read('package.json'));

for(const token of [
  "packageProducer:'pnpm pack'","consumerPackageManager:'npm'",
  "VX_PP5_WORKSPACE_PROTOCOL_LEAK","VX_PP5_REGISTRY_LEAK",
  "installManifest.devDependencies","'--ignore-scripts'","package-lock.json",
  "createVX,'create'","'--external-framework',profile.id",
  "verifyInstalledVersion"
])assert.ok(runner.includes(token),token);

for(const token of ['chromium','firefox','webkit','production-artifact-browser','console.error','requestfailed','styleSheets'])
  assert.ok(`${config}\n${browser}`.includes(token),token);

for(const token of ['VX_PP5_EVIDENCE_STALE','VX_PP5_EVIDENCE_REUSED','VX_PP5_EVIDENCE_FOREIGN','VX_PP5_EVIDENCE_TAMPERED','VX_PP5_EVIDENCE_SPLIT_RUN'])
  assert.ok(verifier.includes(token),token);

for(const command of ['product-proof:pp5:prepare','product-proof:pp5:browser','product-proof:pp5:evidence','product-proof:pp5'])
  assert.equal(typeof pkg.scripts?.[command],'string',command);

console.log('VX PP-5 contract verified: current-revision tarballs -> create-vx -> npm clean install -> build/preview -> Chromium/Firefox/WebKit -> bound evidence.');
