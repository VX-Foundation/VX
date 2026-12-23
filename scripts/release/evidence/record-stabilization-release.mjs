import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const root=process.cwd(), logPath=resolve(root,'release/stabilization-log.json');
const channel=arg('--channel'), version=arg('--version'), revision=arg('--revision'), publishedAt=arg('--published-at'), releaseArtifactDigest=arg('--artifact-digest');
if (!['canary','next'].includes(channel)) throw new Error('VX_STABILIZATION_RECORD_INVALID: --channel must be canary or next.');
if (![version,revision,publishedAt,releaseArtifactDigest].every(Boolean)) throw new Error('VX_STABILIZATION_RECORD_INVALID: version, revision, published-at and artifact-digest are required.');
if (!Number.isFinite(Date.parse(publishedAt))) throw new Error('VX_STABILIZATION_RECORD_INVALID: published-at is invalid.');
if (!/^[a-f0-9]{64}$/u.test(releaseArtifactDigest)) throw new Error('VX_STABILIZATION_RECORD_INVALID: artifact digest must be SHA-256.');
const sha256=(value)=>createHash('sha256').update(value).digest('hex');
const log=JSON.parse(readFileSync(logPath,'utf8'));
if ((log[channel]??[]).some((entry)=>entry.version===version||entry.revision===revision)) throw new Error('VX_STABILIZATION_RECORD_DUPLICATE: version/revision already recorded.');
const core={version,revision,publishedAt,releaseArtifactDigest};
log[channel].push({...core,integrity:sha256(JSON.stringify(core))});
log[channel].sort((a,b)=>Date.parse(a.publishedAt)-Date.parse(b.publishedAt));
writeFileSync(logPath,`${JSON.stringify(log,null,2)}\n`);
console.log(`Recorded ${channel} stabilization release '${version}'.`);
function arg(name){const i=process.argv.indexOf(name);return i>=0?process.argv[i+1]:undefined;}
