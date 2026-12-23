import { readFileSync } from 'node:fs';
import { readJson, requireFile, sha256, verifyJsonIntegrity, verifyReleaseBinding } from './common.mjs';
const evidence=readJson('release/evidence/public-benchmarks.json');
const suite=readJson('benchmarks/public/suite.json');
if (evidence.schema !== 'vx.public-benchmark-release-evidence' || evidence.version !== 1 || evidence.status !== 'complete') throw new Error('VX_PUBLIC_BENCHMARK_EVIDENCE_INCOMPLETE: public benchmark evidence is not complete.');
verifyJsonIntegrity(evidence,'VX_PUBLIC_BENCHMARK_EVIDENCE_INVALID');
verifyReleaseBinding(evidence,'VX_PUBLIC_BENCHMARK_EVIDENCE_STALE');
if (evidence.suiteDigest !== sha256(JSON.stringify(suite))) throw new Error('VX_PUBLIC_BENCHMARK_EVIDENCE_STALE: benchmark suite differs from captured evidence.');
const expected=new Set(suite.frameworks.flatMap((framework)=>suite.scenarios.map((scenario)=>`${framework}:${scenario}`)));
const seen=new Set();
for (const result of evidence.results ?? []) {
  const key=`${result.framework}:${result.scenario}`;
  if (!expected.has(key) || seen.has(key)) throw new Error(`VX_PUBLIC_BENCHMARK_EVIDENCE_INVALID: unexpected/duplicate result '${key}'.`);
  seen.add(key);
  const path=requireFile(result.path,'VX_PUBLIC_BENCHMARK_RESULT_MISSING');
  const payload=JSON.parse(readFileSync(path,'utf8'));
  if (payload.environment?.commit !== evidence.sourceRevision || payload.environment?.dirty !== false) throw new Error(`VX_PUBLIC_BENCHMARK_EVIDENCE_STALE: '${key}' was not captured from the clean release revision.`);
  const copy={...payload}; const claimed=copy.resultIntegrity; delete copy.resultIntegrity;
  const canonical=JSON.stringify(copy);
  const actual=`sha512-${(await import('node:crypto')).createHash('sha512').update(canonical).digest('base64')}`;
  if (claimed !== actual || result.resultIntegrity !== actual) throw new Error(`VX_PUBLIC_BENCHMARK_RESULT_TAMPERED: '${key}' integrity mismatch.`);
}
for (const key of expected) if (!seen.has(key)) throw new Error(`VX_PUBLIC_BENCHMARK_EVIDENCE_INCOMPLETE: missing '${key}'.`);
if (!evidence.environment?.runnerImage || !evidence.environment?.node || !evidence.environment?.hardwareClass) throw new Error('VX_PUBLIC_BENCHMARK_EVIDENCE_INVALID: reproducibility environment metadata is incomplete.');
console.log(`VX public benchmark evidence verified for ${seen.size} native framework/scenario results.`);
