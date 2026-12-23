import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root=process.cwd();
const path=resolve(root,'artifacts/product-proof/framework-validation.json');
if(!existsSync(path)){
  console.error('VX_PRODUCT_PROOF_REPORT_MISSING: no successful unified framework validation report exists.');
  console.error('Run `pnpm validate:framework`.');
  process.exit(1);
}
const report=JSON.parse(readFileSync(path,'utf8'));
console.log('\nVX Framework Validation Evidence');
console.log('────────────────────────────────────────────────────────');
console.log(`Status:       ${report.status}`);
console.log(`Revision:     ${report.sourceRevision}`);
console.log(`Repository:   ${report.sourceRepository}`);
console.log(`Run:          ${report.workflowRunId}`);
console.log(`Attempt:      ${report.workflowRunAttempt}`);
for(const [id,phase] of Object.entries(report.phases??{})){
  const details=id==='PP-5'?` (${phase.projects} consumers, ${phase.browserCells}/12 browser cells)`:'';
  console.log(`${id.padEnd(5)}        ${String(phase.status).toUpperCase()}${details}`);
}
console.log('────────────────────────────────────────────────────────');
console.log('This report exists only after material PP-3 and PP-5 proof passes.');
