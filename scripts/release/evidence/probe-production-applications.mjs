import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root=process.cwd(), path=resolve(root,'release/evidence/production-applications.json');
const sha256=(value)=>createHash('sha256').update(value).digest('hex');
const sourceRevision=process.env.GITHUB_SHA ?? process.env.VX_SOURCE_REVISION;
const sourceRepository=process.env.GITHUB_REPOSITORY ?? process.env.VX_SOURCE_REPOSITORY;
if (!sourceRevision || !sourceRepository) throw new Error('VX_PRODUCTION_PROBE_UNBOUND: source revision/repository are required.');
const ids=['dashboard','commerce','collaboration'];
const urls=Object.fromEntries(ids.map((id)=>[id,process.env[`VX_PRODUCTION_${id.toUpperCase()}_URL`]]));
for (const id of ids) if (!urls[id] || !/^https:\/\//u.test(urls[id])) throw new Error(`VX_PRODUCTION_PROBE_CONFIG: missing HTTPS URL for '${id}'.`);
const previous=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):undefined;
const applications=[];
for (const id of ids) {
  const started=Date.now();
  const response=await fetch(urls[id],{redirect:'error',headers:{'user-agent':'VX-Stable-Readiness-Probe/1'}});
  const body=await response.arrayBuffer();
  const observation={observedAt:new Date().toISOString(),revision:sourceRevision,status:response.ok?'passed':'failed',http:{status:response.status,contentLength:body.byteLength,durationMs:Date.now()-started}};
  const old=previous?.applications?.find((entry)=>entry.id===id);
  const observations=[...(old?.observations ?? []),observation].slice(-64);
  applications.push({id,url:urls[id],environment:'production',status:response.ok?'healthy':'failed',firstObservedAt:old?.firstObservedAt ?? observation.observedAt,lastObservedAt:observation.observedAt,observations});
}
const core={schema:'vx.production-applications-evidence',version:1,status:'collecting',sourceRevision,sourceRepository,applications};
writeFileSync(path,`${JSON.stringify({...core,integrity:sha256(JSON.stringify(core))},null,2)}\n`);
console.log('VX production observations recorded. Stable remains blocked until the policy duration and observation requirements are met.');
