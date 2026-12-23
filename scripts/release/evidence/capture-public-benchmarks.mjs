import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';

const root=process.cwd();
const resultsRoot=resolve(root,'benchmarks/public/results');
if (!existsSync(resultsRoot)) throw new Error('VX_PUBLIC_BENCHMARK_CAPTURE_MISSING: benchmark results directory does not exist.');
const runs=readdirSync(resultsRoot).map((name)=>({name,path:resolve(resultsRoot,name)})).filter((entry)=>statSync(entry.path).isDirectory()).sort((a,b)=>statSync(b.path).mtimeMs-statSync(a.path).mtimeMs);
if (!runs.length) throw new Error('VX_PUBLIC_BENCHMARK_CAPTURE_MISSING: no benchmark run exists.');
const run=runs[0];
const suite=JSON.parse(readFileSync(resolve(root,'benchmarks/public/suite.json'),'utf8'));
const sha256=(value)=>createHash('sha256').update(value).digest('hex');
const sourceRevision=process.env.GITHUB_SHA;
const sourceRepository=process.env.GITHUB_REPOSITORY;
if (!sourceRevision || !sourceRepository) throw new Error('VX_PUBLIC_BENCHMARK_CAPTURE_UNBOUND: GITHUB_SHA and GITHUB_REPOSITORY are required.');
const results=[];
for (const framework of suite.frameworks) for (const scenario of suite.scenarios) {
  const path=resolve(run.path,`${framework}-${scenario}.json`);
  if (!existsSync(path)) throw new Error(`VX_PUBLIC_BENCHMARK_CAPTURE_INCOMPLETE: missing ${framework}/${scenario}.`);
  const payload=JSON.parse(readFileSync(path,'utf8'));
  if (payload.environment?.commit !== sourceRevision || payload.environment?.dirty !== false) throw new Error(`VX_PUBLIC_BENCHMARK_CAPTURE_STALE: ${framework}/${scenario} does not belong to the clean release revision.`);
  results.push({framework,scenario,path:relative(root,path).replaceAll('\\','/'),resultIntegrity:payload.resultIntegrity});
}
const core={
  schema:'vx.public-benchmark-release-evidence',version:1,status:'complete',
  sourceRevision,sourceRepository,capturedAt:new Date().toISOString(),
  suiteDigest:sha256(JSON.stringify(suite)),
  environment:{
    runnerImage:process.env.VX_BENCH_RUNNER_IMAGE ?? 'unbound',
    node:process.version,
    hardwareClass:process.env.VX_BENCH_HARDWARE_CLASS ?? 'unbound'
  },
  resultDirectory:relative(root,run.path).replaceAll('\\','/'),
  results
};
if (Object.values(core.environment).includes('unbound')) throw new Error('VX_PUBLIC_BENCHMARK_CAPTURE_UNBOUND: runner image/hardware class are required.');
const evidence={...core,integrity:sha256(JSON.stringify(core))};
mkdirSync(resolve(root,'release/evidence'),{recursive:true});
writeFileSync(resolve(root,'release/evidence/public-benchmarks.json'),`${JSON.stringify(evidence,null,2)}\n`);
console.log(`VX public benchmark release evidence captured: ${results.length} native results.`);
