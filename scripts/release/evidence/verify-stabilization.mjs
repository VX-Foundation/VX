import { readJson, daysBetween, sha256 } from './common.mjs';
const policy=readJson('release/stabilization-policy.json');
const log=readJson('release/stabilization-log.json');
for (const channel of ['canary','next']) {
  const entries=log[channel];
  const rule=policy[channel];
  if (!Array.isArray(entries) || entries.length<rule.minimumReleases) throw new Error(`VX_STABILIZATION_INCOMPLETE: ${channel} requires at least ${rule.minimumReleases} releases.`);
  const ordered=[...entries].sort((a,b)=>Date.parse(a.publishedAt)-Date.parse(b.publishedAt));
  const elapsed=daysBetween(ordered[0].publishedAt,ordered.at(-1).publishedAt);
  if (!Number.isFinite(elapsed) || elapsed<rule.minimumCalendarDays) throw new Error(`VX_STABILIZATION_INCOMPLETE: ${channel} requires ${rule.minimumCalendarDays} calendar days; ${Number.isFinite(elapsed)?elapsed.toFixed(1):'invalid'} recorded.`);
  const versions=new Set(), revisions=new Set();
  for (const entry of entries) {
    if (!entry.version || !entry.revision || !entry.publishedAt || !entry.releaseArtifactDigest || !entry.integrity) throw new Error(`VX_STABILIZATION_INVALID: ${channel} entry is incomplete.`);
    if (versions.has(entry.version) || revisions.has(entry.revision)) throw new Error(`VX_STABILIZATION_INVALID: ${channel} contains duplicate version/revision evidence.`);
    versions.add(entry.version); revisions.add(entry.revision);
    const core={...entry}; delete core.integrity;
    if (entry.integrity!==sha256(JSON.stringify(core))) throw new Error(`VX_STABILIZATION_TAMPERED: ${channel} entry '${entry.version}' integrity mismatch.`);
  }
}
const open=(log.incidents??[]).filter((incident)=>incident.status!=='closed'&&['critical','high'].includes(incident.severity));
if (open.length>(policy.next?.maximumOpenSeverityHighIncidents??0)) throw new Error(`VX_STABILIZATION_BLOCKER: ${open.length} high/critical incident(s) remain open.`);
console.log('VX canary/next stabilization evidence verified.');
