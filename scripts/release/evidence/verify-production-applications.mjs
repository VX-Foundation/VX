import { readJson, daysBetween, verifyJsonIntegrity, verifyReleaseBinding } from './common.mjs';
const evidence=readJson('release/evidence/production-applications.json');
const policy=readJson('release/stabilization-policy.json').productionApplications;
if (evidence.schema !== 'vx.production-applications-evidence' || evidence.version !== 1 || evidence.status !== 'complete') throw new Error('VX_PRODUCTION_APPLICATIONS_INCOMPLETE: production application evidence is not complete.');
verifyJsonIntegrity(evidence,'VX_PRODUCTION_APPLICATIONS_INVALID');
verifyReleaseBinding(evidence,'VX_PRODUCTION_APPLICATIONS_STALE');
const expected=new Set(policy.requiredApplications), seen=new Set();
for (const app of evidence.applications ?? []) {
  if (!expected.has(app.id) || seen.has(app.id)) throw new Error(`VX_PRODUCTION_APPLICATIONS_INVALID: unexpected/duplicate app '${app.id}'.`);
  seen.add(app.id);
  if (!/^https:\/\//u.test(app.url ?? '')) throw new Error(`VX_PRODUCTION_APPLICATIONS_INVALID: '${app.id}' requires an HTTPS production URL.`);
  if (app.environment !== 'production' || app.status !== 'healthy') throw new Error(`VX_PRODUCTION_APPLICATIONS_INVALID: '${app.id}' is not recorded healthy in production.`);
  const elapsed=daysBetween(app.firstObservedAt,app.lastObservedAt);
  if (!Number.isFinite(elapsed) || elapsed < policy.minimumCalendarDays) throw new Error(`VX_PRODUCTION_APPLICATIONS_STABILIZATION: '${app.id}' requires ${policy.minimumCalendarDays} days; ${Number.isFinite(elapsed)?elapsed.toFixed(1):'invalid'} recorded.`);
  if (!Array.isArray(app.observations) || app.observations.length < 3) throw new Error(`VX_PRODUCTION_APPLICATIONS_INVALID: '${app.id}' requires at least 3 independent production observations.`);
  if (app.observations.some((o)=>o.status!=='passed' || !o.observedAt || !o.revision || !o.http?.status || o.http.status<200 || o.http.status>=400)) throw new Error(`VX_PRODUCTION_APPLICATIONS_INVALID: '${app.id}' contains a failed/incomplete observation.`);
}
for (const id of expected) if (!seen.has(id)) throw new Error(`VX_PRODUCTION_APPLICATIONS_INCOMPLETE: missing '${id}'.`);
console.log(`VX production application evidence verified for ${seen.size} required applications.`);
