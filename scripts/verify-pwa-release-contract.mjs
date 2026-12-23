import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const contractPath = resolve(root, 'quality/pwa-phase-delivery-contract.json');
const packagePath = resolve(root, 'package.json');

function fail(code, message) {
  console.error(`${code}: ${message}`);
  process.exitCode = 1;
  throw new Error(message);
}

function requirePath(path, code = 'VX_PWA_RELEASE_CONTRACT_INCOMPLETE') {
  if (!existsSync(resolve(root, path))) fail(code, `Required phase evidence is missing: ${path}`);
}

const contract = JSON.parse(readFileSync(contractPath, 'utf8'));
const pkg = JSON.parse(readFileSync(packagePath, 'utf8'));
const requiredEvidence = ['implementation', 'tests', 'docs', 'appsDocs', 'examples', 'diagnostics', 'devtools', 'releaseGate'];

if (contract.version !== 1 || contract.effectiveFrom !== 'P15') {
  fail('VX_PWA_RELEASE_CONTRACT_INCOMPLETE', 'PWA phase delivery contract must be version 1 and effective from P15.');
}
if (JSON.stringify(contract.requiredEvidence) !== JSON.stringify(requiredEvidence)) {
  fail('VX_PWA_RELEASE_CONTRACT_INCOMPLETE', `requiredEvidence must be exactly: ${requiredEvidence.join(', ')}`);
}
if (contract.devtoolsPolicy !== 'required-when-runtime-observable') {
  fail('VX_PWA_RELEASE_CONTRACT_INCOMPLETE', 'DevTools policy must remain required-when-runtime-observable.');
}
if (!Array.isArray(contract.phases) || contract.phases.length === 0) {
  fail('VX_PWA_RELEASE_CONTRACT_INCOMPLETE', 'At least one governed PWA phase is required.');
}

const canonicalDocs = [
  'README.md', 'installation.md', 'manifest.md', 'icons.md', 'service-worker.md', 'precache.md',
  'runtime-caching.md', 'offline.md', 'updates.md', 'installation-ux.md', 'push-and-notifications.md',
  'background-capabilities.md', 'security.md', 'router-and-data.md', 'devtools.md', 'deployment.md',
  'testing.md', 'troubleshooting.md'
];
const actualDocs = readdirSync(resolve(root, 'docs/pwa')).filter((name) => name.endsWith('.md')).sort();
if (JSON.stringify(actualDocs) !== JSON.stringify([...canonicalDocs].sort())) {
  fail('VX_PWA_DOCS_STRUCTURE_DRIFT', `docs/pwa must contain exactly the ${canonicalDocs.length} canonical P15 documents.`);
}

for (const phase of contract.phases) {
  for (const key of requiredEvidence) {
    if (!(key in phase)) fail('VX_PWA_RELEASE_CONTRACT_INCOMPLETE', `${phase.id} is missing '${key}' evidence.`);
  }
  for (const key of ['implementation', 'tests', 'docs', 'appsDocs', 'examples']) {
    if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_PWA_RELEASE_CONTRACT_INCOMPLETE', `${phase.id}.${key} must contain evidence paths.`);
    for (const path of phase[key]) requirePath(path, key === 'appsDocs' ? 'VX_PWA_APPS_DOCS_DRIFT' : key === 'examples' ? 'VX_PWA_EXAMPLE_EVIDENCE_MISSING' : undefined);
  }
  if (!Array.isArray(phase.diagnostics) || phase.diagnostics.length === 0 || phase.diagnostics.some((code) => !/^VX_PWA_[A-Z0-9_]+$/.test(code))) {
    fail('VX_PWA_RELEASE_CONTRACT_INCOMPLETE', `${phase.id}.diagnostics must contain explicit VX_PWA_* diagnostic codes.`);
  }
  if (!phase.devtools || typeof phase.devtools.applicable !== 'boolean') {
    fail('VX_PWA_RELEASE_CONTRACT_INCOMPLETE', `${phase.id}.devtools must explicitly state whether DevTools applies.`);
  }
  if (phase.devtools.applicable) {
    if (!Array.isArray(phase.devtools.evidence) || phase.devtools.evidence.length === 0) fail('VX_PWA_RELEASE_CONTRACT_INCOMPLETE', `${phase.id} requires DevTools evidence.`);
    for (const path of phase.devtools.evidence) requirePath(path);
  } else if (typeof phase.devtools.reason !== 'string' || phase.devtools.reason.trim().length < 24) {
    fail('VX_PWA_RELEASE_CONTRACT_INCOMPLETE', `${phase.id} must explain why DevTools is not applicable.`);
  }
  if (!Array.isArray(phase.releaseGate) || phase.releaseGate.length === 0) {
    fail('VX_PWA_RELEASE_CONTRACT_INCOMPLETE', `${phase.id}.releaseGate must name package scripts.`);
  }
  for (const script of phase.releaseGate) {
    if (typeof pkg.scripts?.[script] !== 'string') fail('VX_PWA_RELEASE_CONTRACT_INCOMPLETE', `${phase.id} references missing package script '${script}'.`);
  }
}

const latest = contract.phases.at(-1);
if (latest?.id !== 'P15') fail('VX_PWA_RELEASE_CONTRACT_INCOMPLETE', 'The latest governed phase must be P15 for this release.');
if (!pkg.scripts['verify:pwa']?.includes('verify:pwa:release-contract')) {
  fail('VX_PWA_RELEASE_CONTRACT_INCOMPLETE', 'verify:pwa must execute verify:pwa:release-contract.');
}
if (!pkg.scripts['release:stable:check']?.includes('verify:pwa')) {
  fail('VX_PWA_RELEASE_CONTRACT_INCOMPLETE', 'release:stable:check must transitively execute the PWA phase delivery gate through verify:pwa.');
}

const productionExample = readFileSync(resolve(root, 'packages/pwa/examples/production-config.ts'), 'utf8');
const installExample = readFileSync(resolve(root, 'packages/pwa/examples/install-controller.ts'), 'utf8');
for (const token of ["pwaGrant()", "updateViaCache: 'none'", "fallback: 'foreground'", "fallback: '/offline'"]) {
  if (!productionExample.includes(token)) fail('VX_PWA_EXAMPLE_EVIDENCE_MISSING', `Production example is missing '${token}'.`);
}
for (const token of ['pwa.installable', 'pwa.install()', "result.status === 'failed'"]) {
  if (!installExample.includes(token)) fail('VX_PWA_EXAMPLE_EVIDENCE_MISSING', `Install example is missing '${token}'.`);
}

console.log(`VX PWA P15 release contract verified: ${contract.phases.length} governed phase, ${canonicalDocs.length} canonical docs, examples, diagnostics, DevTools applicability and Stable-gate wiring.`);
