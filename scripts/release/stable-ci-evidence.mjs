import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const path = resolve(root, 'artifacts/release/stable-ci-evidence.json');
const mode = process.argv.includes('--write') ? 'write' : process.argv.includes('--verify') ? 'verify' : undefined;
if (!mode) throw new Error('Use --write or --verify.');

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const requiredContext = () => {
  const context = {
    sourceRevision: process.env.GITHUB_SHA ?? 'local-unbound',
    workflowRunId: process.env.GITHUB_RUN_ID ?? 'local-unbound',
    workflowRunAttempt: process.env.GITHUB_RUN_ATTEMPT ?? 'local-unbound',
    sourceRepository: process.env.GITHUB_REPOSITORY ?? 'local-unbound'
  };
  for (const [key, value] of Object.entries(context)) if (value === 'local-unbound') throw new Error(`VX_STABLE_CI_EVIDENCE_UNBOUND: missing ${key}.`);
  return context;
};

if (mode === 'write') {
  const core = {
    schema: 'vx.stable-ci-evidence', version: 1, status: 'passed',
    generatedAt: new Date().toISOString(),
    ...requiredContext(),
    workflowContractDigest: sha256(readFileSync(resolve(root, '.github/workflows/release.yml'), 'utf8')),
    completedGates: [
      'source-tree','version-sync','release-candidate','browser','pwa-browser',
      'pwa-browser-evidence','optional-libraries-installed','optional-libraries-browser',
      'optional-libraries-evidence','native-public-benchmarks','repository-check','protected-github-checks'
    ]
  };
  mkdirSync(resolve(root, 'artifacts/release'), { recursive: true });
  writeFileSync(path, `${JSON.stringify({ ...core, evidenceDigest: sha256(JSON.stringify(core)) }, null, 2)}\n`);
  console.log('VX Stable CI evidence written.');
} else {
  if (!existsSync(path)) throw new Error('VX_STABLE_CI_EVIDENCE_MISSING: stable CI evidence artifact is missing.');
  const evidence = JSON.parse(readFileSync(path, 'utf8'));
  if (evidence.schema !== 'vx.stable-ci-evidence' || evidence.version !== 1 || evidence.status !== 'passed') throw new Error('VX_STABLE_CI_EVIDENCE_INVALID: invalid stable CI evidence.');
  const expected = requiredContext();
  for (const [key, value] of Object.entries(expected)) if (evidence[key] !== value) throw new Error(`VX_STABLE_CI_EVIDENCE_REUSED: ${key} differs from the current release context.`);
  if (evidence.workflowContractDigest !== sha256(readFileSync(resolve(root, '.github/workflows/release.yml'), 'utf8'))) throw new Error('VX_STABLE_CI_EVIDENCE_STALE: release workflow contract changed after evidence was produced.');
  const core = { ...evidence }; delete core.evidenceDigest;
  if (evidence.evidenceDigest !== sha256(JSON.stringify(core))) throw new Error('VX_STABLE_CI_EVIDENCE_TAMPERED: evidence digest does not match its content.');
  console.log('VX Stable CI evidence verified.');
}
