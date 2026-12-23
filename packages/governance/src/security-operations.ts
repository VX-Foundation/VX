import {
  ORGANIZATION_OPERATIONAL_AUDIT_SCHEMA,
  ORGANIZATION_SECURITY_ALERT_SCHEMA,
  type OrganizationOperationalAuditRecord,
  type OrganizationSecurityAlert,
  type OrganizationSecurityEventCode,
  type OrganizationSecuritySeverity
} from './types.js';
import { canonicalizeGovernanceValue, sha256Integrity } from './signing.js';

export interface OrganizationOperationalEventInput {
  observedAt: string;
  organization: string;
  code: OrganizationSecurityEventCode;
  severity?: OrganizationSecuritySeverity;
  subject: string;
  artifactDigest?: string;
  detail?: string;
}

export function createOrganizationOperationalAuditRecord(input: OrganizationOperationalEventInput, previous?: OrganizationOperationalAuditRecord): OrganizationOperationalAuditRecord {
  const base = {
    schema: ORGANIZATION_OPERATIONAL_AUDIT_SCHEMA,
    auditVersion: 1 as const,
    sequence: previous ? previous.sequence + 1 : 0,
    observedAt: canonicalTime(input.observedAt, 'operationalAudit.observedAt'),
    organization: text(input.organization, 'operationalAudit.organization', 256),
    code: eventCode(input.code),
    severity: input.severity ?? defaultSeverity(input.code),
    subject: text(input.subject, 'operationalAudit.subject', 256),
    ...(input.artifactDigest ? { artifactDigest: integrity(input.artifactDigest, 'operationalAudit.artifactDigest') } : {}),
    ...(input.detail ? { detail: text(input.detail, 'operationalAudit.detail', 512) } : {}),
    previousHash: previous?.hash ?? null
  };
  if (previous && (previous.organization !== base.organization || Date.parse(base.observedAt) < Date.parse(previous.observedAt))) throw new Error('VX_GOVERNANCE_OPERATIONAL_AUDIT_CHAIN_INVALID: Organization must remain stable and timestamps cannot move backward.');
  const hash = sha256Integrity(canonicalizeGovernanceValue(base));
  return Object.freeze({ ...base, hash });
}

export function validateOrganizationOperationalAuditRecord(value: unknown): OrganizationOperationalAuditRecord {
  const raw=record(value,'operational audit record');exact(raw,new Set(['schema','auditVersion','sequence','observedAt','organization','code','severity','subject','artifactDigest','detail','previousHash','hash']),'operational audit record');
  if(raw['schema']!==ORGANIZATION_OPERATIONAL_AUDIT_SCHEMA||raw['auditVersion']!==1)throw new TypeError('VX operational audit schema/version is unsupported.');
  const base={schema:ORGANIZATION_OPERATIONAL_AUDIT_SCHEMA,auditVersion:1 as const,sequence:nonNegative(raw['sequence'],'operationalAudit.sequence'),observedAt:canonicalTime(raw['observedAt'],'operationalAudit.observedAt'),organization:text(raw['organization'],'operationalAudit.organization',256),code:eventCode(raw['code']),severity:severity(raw['severity']),subject:text(raw['subject'],'operationalAudit.subject',256),...(raw['artifactDigest']===undefined?{}:{artifactDigest:integrity(raw['artifactDigest'],'operationalAudit.artifactDigest')}),...(raw['detail']===undefined?{}:{detail:text(raw['detail'],'operationalAudit.detail',512)}),previousHash:raw['previousHash']===null?null:integrity(raw['previousHash'],'operationalAudit.previousHash')};
  const hash=integrity(raw['hash'],'operationalAudit.hash');if(hash!==sha256Integrity(canonicalizeGovernanceValue(base)))throw new Error('VX_GOVERNANCE_OPERATIONAL_AUDIT_TAMPERED: Audit record hash is invalid.');return Object.freeze({...base,hash});
}

export function verifyOrganizationOperationalAuditTrail(values: readonly unknown[]): readonly OrganizationOperationalAuditRecord[] {
  if(!Array.isArray(values))throw new TypeError('VX operational audit trail must be an array.');
  const records=values.map(validateOrganizationOperationalAuditRecord);for(let i=0;i<records.length;i+=1){const current=records[i]!,previous=i===0?undefined:records[i-1];if(current.sequence!==i)throw new Error('VX_GOVERNANCE_OPERATIONAL_AUDIT_CHAIN_INVALID: Audit sequence is not contiguous.');if((current.previousHash??null)!==(previous?.hash??null))throw new Error('VX_GOVERNANCE_OPERATIONAL_AUDIT_CHAIN_INVALID: previousHash does not match.');if(previous&&(current.organization!==previous.organization||Date.parse(current.observedAt)<Date.parse(previous.observedAt)))throw new Error('VX_GOVERNANCE_OPERATIONAL_AUDIT_CHAIN_INVALID: Audit organization/time ordering is invalid.');}
  return Object.freeze(records);
}

export function evaluateOrganizationSecurityAlerts(values: readonly unknown[], options: { includeWarnings?: boolean; createdAt?: string } = {}): readonly OrganizationSecurityAlert[] {
  const records=verifyOrganizationOperationalAuditTrail(values);const createdAt=canonicalTime(options.createdAt??new Date().toISOString(),'securityAlert.createdAt');const alerts:OrganizationSecurityAlert[]=[];
  for(const record of records){if(record.severity==='info')continue;if(record.severity==='warning'&&!options.includeWarnings)continue;const alertSeverity=record.severity==='warning'?'warning':record.severity;const fingerprint=sha256Integrity(canonicalizeGovernanceValue({organization:record.organization,code:record.code,subject:record.subject,artifactDigest:record.artifactDigest??null}));alerts.push(Object.freeze({schema:ORGANIZATION_SECURITY_ALERT_SCHEMA,alertVersion:1,createdAt,organization:record.organization,severity:alertSeverity,code:record.code,subject:record.subject,sourceSequence:record.sequence,fingerprint}));}
  return Object.freeze(alerts);
}

function defaultSeverity(code:OrganizationSecurityEventCode):OrganizationSecuritySeverity{switch(code){case'transparency-split-view':return'critical';case'remote-signing-failure':case'recovery-aborted':return'high';case'transparency-replica-lag':case'break-glass-used':return'warning';default:return'info';}}
function eventCode(value:unknown):OrganizationSecurityEventCode{if(value!=='transparency-split-view'&&value!=='transparency-replica-lag'&&value!=='remote-signing-failure'&&value!=='recovery-authorized'&&value!=='recovery-applying'&&value!=='recovery-committed'&&value!=='recovery-aborted'&&value!=='break-glass-used')throw new TypeError('VX operationalAudit.code is invalid.');return value;}
function severity(value:unknown):OrganizationSecuritySeverity{if(value!=='info'&&value!=='warning'&&value!=='high'&&value!=='critical')throw new TypeError('VX operationalAudit.severity is invalid.');return value;}
function record(value:unknown,label:string):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError(`VX ${label} must be an object.`);const p=Object.getPrototypeOf(value);if(p!==Object.prototype&&p!==null)throw new TypeError(`VX ${label} must use a plain object prototype.`);for(const[k,d]of Object.entries(Object.getOwnPropertyDescriptors(value)))if(d.get||d.set)throw new TypeError(`VX ${label} field '${k}' cannot be an accessor.`);return value as Record<string,unknown>;}
function exact(raw:Record<string,unknown>,allowed:ReadonlySet<string>,label:string):void{for(const key of Object.keys(raw))if(!allowed.has(key))throw new TypeError(`Unknown VX ${label} field '${key}'.`);}
function text(value:unknown,label:string,max:number):string{if(typeof value!=='string'||!value.trim()||value.length>max||/[\0\r\n]/u.test(value))throw new TypeError(`VX ${label} is invalid.`);return value;}
function canonicalTime(value:unknown,label:string):string{const v=text(value,label,64);const t=Date.parse(v);if(!Number.isFinite(t)||new Date(t).toISOString()!==v)throw new TypeError(`VX ${label} must be canonical ISO-8601 UTC time.`);return v;}
function integrity(value:unknown,label:string):string{const v=text(value,label,128);if(!/^sha256-[A-Za-z0-9+/]{43}=$/u.test(v))throw new TypeError(`VX ${label} must be sha256 integrity.`);return v;}
function nonNegative(value:unknown,label:string):number{if(!Number.isSafeInteger(value)||Number(value)<0)throw new TypeError(`VX ${label} must be a non-negative safe integer.`);return Number(value);}
