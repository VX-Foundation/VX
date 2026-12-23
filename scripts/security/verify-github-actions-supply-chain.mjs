import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const WORKFLOW_DIR = '.github/workflows';
const PINNED = new Map([
  ['actions/checkout', 'de0fac2e4500dabe0009e67214ff5f5447ce83dd'],
  ['actions/setup-node', '48b55a011bda9f5d6aeb4c2d9c7362e8dae4041e'],
  ['pnpm/action-setup', '08c4be7e2e672a47d11bd04269e27e5f3e8529cb'],
  ['actions/upload-artifact', 'b7c566a772e6b6bfb58ed0dc250532a479d7789f'],
  ['actions/download-artifact', '70fc10c6e5e1ce46ad2ea6f2b72d43f7d47b13c3'],
  ['actions/dependency-review-action', 'a1d282b36b6f3519aa1f3fc636f609c47dddb294'],
  ['github/codeql-action/init', 'ff2f1c621b7f889edc0d3c761ac2e6a3f8cdb0dd'],
  ['github/codeql-action/analyze', 'ff2f1c621b7f889edc0d3c761ac2e6a3f8cdb0dd'],
]);

const failures = [];
for (const name of readdirSync(WORKFLOW_DIR).filter((n) => /\.ya?ml$/.test(n))) {
  const path = join(WORKFLOW_DIR, name);
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(/^\s*-?\s*uses:\s*([^\s#]+)(?:\s+#.*)?$/);
    if (!m) continue;
    const spec = m[1];
    if (spec.startsWith('./')) continue;
    const at = spec.lastIndexOf('@');
    if (at < 1) {
      failures.push(`${path}:${i + 1}: action reference has no immutable revision: ${spec}`);
      continue;
    }
    const action = spec.slice(0, at);
    const rev = spec.slice(at + 1);
    if (!/^[0-9a-f]{40}$/.test(rev)) {
      failures.push(`${path}:${i + 1}: mutable or non-full action revision is forbidden: ${spec}`);
      continue;
    }
    const expected = PINNED.get(action);
    if (!expected) {
      failures.push(`${path}:${i + 1}: external action is not in the reviewed allowlist: ${action}@${rev}`);
      continue;
    }
    if (rev !== expected) {
      failures.push(`${path}:${i + 1}: ${action} SHA is not the reviewed pin (expected ${expected}, got ${rev})`);
    }
  }
}

const release = readFileSync('.github/workflows/release.yml', 'utf8');
const releaseLines = release.split(/\r?\n/);
function jobBlock(jobName) {
  const start = releaseLines.findIndex((line) => line === `  ${jobName}:`);
  if (start < 0) return [];
  let end = releaseLines.length;
  for (let i = start + 1; i < releaseLines.length; i += 1) {
    if (/^  [A-Za-z0-9_-]+:$/.test(releaseLines[i])) { end = i; break; }
  }
  return releaseLines.slice(start, end);
}
const publishBlock = jobBlock('publish').join('\n');
if (!/^    permissions:\n(?:      [^\n]+\n)*?      contents: write\n(?:      [^\n]+\n)*?      id-token: write/m.test(`${publishBlock}\n`)) {
  failures.push('release.yml: publish job must explicitly own contents:write and id-token:write');
}
if (!/persist-credentials:\s*false/.test(publishBlock)) {
  failures.push('release.yml: privileged publish checkout must set persist-credentials: false');
}
if (!/package-manager-cache:\s*false/.test(publishBlock) || /cache:\s*pnpm/.test(publishBlock)) {
  failures.push('release.yml: privileged publish job must not use package-manager cache');
}
const topPermissionsIndex = releaseLines.findIndex((line) => line === 'permissions:');
let topPermissionBlock = '';
if (topPermissionsIndex >= 0) {
  const collected = [];
  for (let i = topPermissionsIndex + 1; i < releaseLines.length && /^  /.test(releaseLines[i]); i += 1) collected.push(releaseLines[i]);
  topPermissionBlock = collected.join('\n');
}
if (/contents:\s*write/.test(topPermissionBlock)) {
  failures.push('release.yml: repository-wide contents:write is forbidden; write privilege must be publish-job scoped');
}
if (/id-token:\s*write/.test(topPermissionBlock)) {
  failures.push('release.yml: repository-wide id-token:write is forbidden; OIDC must be publish-job scoped');
}

if (failures.length) {
  console.error('VX_GITHUB_ACTIONS_SUPPLY_CHAIN_VIOLATION');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`GitHub Actions supply-chain verified: ${PINNED.size} reviewed action entrypoints; all workflow references use full immutable SHAs.`);
