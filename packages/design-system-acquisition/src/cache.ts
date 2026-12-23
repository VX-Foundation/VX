import { createHash } from 'node:crypto';
import { canonicalizeDesignSystemValue, parseStrictDesignJson } from '@vx-foundation/design-system';
import { designSystemSourceIntegrity } from '@vx-foundation/design-system-security';
import { readVerifiedCacheFile, writeCacheFileAtomic } from './filesystem.js';

const ROOT = '.vx/cache/design-systems/remote'; const MAX_RECORD_BYTES = 20 * 1024 * 1024;
const SCHEMA = 'https://vx.veellv.tech/schemas/design-system-remote-cache/v1' as const;
export interface RemoteCacheRecord { requestFingerprint:string; source:string; sourceIntegrity:string; url:string; status:number; etag?:string; lastModified?:string; fetchedAt:string; }
export function createRemoteRequestFingerprint(value: unknown): string { return createHash('sha256').update(canonicalizeDesignSystemValue(value)).digest('hex'); }
export function remoteSourceId(fingerprint:string):string { if(!/^[a-f0-9]{64}$/u.test(fingerprint)) throw new TypeError('VX remote request fingerprint is invalid.'); return `remote/${fingerprint}`; }
export function readRemoteCache(root:string,fingerprint:string):RemoteCacheRecord|undefined {
  safeFingerprint(fingerprint);
  const source=readVerifiedCacheFile(root,`${ROOT}/${fingerprint}.json`,MAX_RECORD_BYTES);
  if(source===undefined) return undefined;
  try { return parseRecord(source,fingerprint); } catch { return undefined; }
}
export function writeRemoteCache(root:string,record:RemoteCacheRecord):void {
  safeFingerprint(record.requestFingerprint);
  const out={schema:SCHEMA,cacheVersion:1,...record};
  const text=`${canonicalizeDesignSystemValue(out)}\n`;
  writeCacheFileAtomic(root,`${ROOT}/${record.requestFingerprint}.json`,text,MAX_RECORD_BYTES);
}
function parseRecord(text:string,expected:string):RemoteCacheRecord {
  if(Buffer.byteLength(text)>MAX_RECORD_BYTES) throw new Error('cache oversized');
  const raw=parseStrictDesignJson(text);
  if(!plain(raw)) throw new Error('invalid remote cache');
  const allowed=new Set(['schema','cacheVersion','requestFingerprint','source','sourceIntegrity','url','status','etag','lastModified','fetchedAt']);
  if(Object.keys(raw).some((key)=>!allowed.has(key))||raw['schema']!==SCHEMA||raw['cacheVersion']!==1||raw['requestFingerprint']!==expected||typeof raw['source']!=='string'||typeof raw['sourceIntegrity']!=='string'||typeof raw['url']!=='string'||raw['status']!==200||typeof raw['fetchedAt']!=='string') throw new Error('invalid remote cache');
  if(designSystemSourceIntegrity(raw['source'])!==raw['sourceIntegrity']) throw new Error('remote cache integrity mismatch');
  let url:URL; try{url=new URL(raw['url']);}catch{throw new Error('invalid remote cache URL');}
  if(url.protocol!=='https:'||url.username||url.password||url.hash||url.search||url.port&&url.port!=='443') throw new Error('invalid remote cache URL');
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(raw['fetchedAt'])||!Number.isFinite(Date.parse(raw['fetchedAt']))) throw new Error('invalid remote cache timestamp');
  const etag=optionalMetadata(raw['etag'],'etag'); const lastModified=optionalMetadata(raw['lastModified'],'last-modified');
  return Object.freeze({requestFingerprint:expected,source:raw['source'],sourceIntegrity:raw['sourceIntegrity'],url:raw['url'],status:200,...(etag?{etag}:{}),...(lastModified?{lastModified}:{}),fetchedAt:raw['fetchedAt']});
}
function optionalMetadata(value:unknown,label:string):string|undefined { if(value===undefined)return undefined; if(typeof value!=='string'||!value||value.length>4096||/[\0\r\n]/u.test(value)) throw new Error(`invalid remote cache ${label}`); return value; }
function safeFingerprint(value:string):void { if(!/^[a-f0-9]{64}$/u.test(value)) throw new TypeError('VX remote cache fingerprint is invalid.'); }
function plain(value:unknown):value is Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))return false; const p=Object.getPrototypeOf(value); return (p===Object.prototype||p===null)&&Object.values(Object.getOwnPropertyDescriptors(value)).every((d)=>!d.get&&!d.set);}
