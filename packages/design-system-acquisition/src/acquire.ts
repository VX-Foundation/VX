import { designSystemSourceIntegrity } from '@vx-foundation/design-system-security';
import type { DesignSystemRemoteSourceConfig } from '@vx-foundation/types';
import { buildRemoteCredentialHeaders } from './credentials.js';
import { createRemoteRequestFingerprint, readRemoteCache, remoteSourceId, writeRemoteCache } from './cache.js';
import { nodeHttpsTransport } from './network.js';
import { assertRemoteAllowed, validateRemoteSecurityPolicy, validateRemoteSource } from './policy.js';
import type { RemoteAcquireInput, RemoteDesignSystemAcquisition, RemoteHttpTransport } from './types.js';

export async function acquireRemoteDesignSystemSource(input: RemoteAcquireInput, transport: RemoteHttpTransport = nodeHttpsTransport): Promise<RemoteDesignSystemAcquisition> {
  const policy=validateRemoteSecurityPolicy(input.policy); const remote=validateRemoteSource(input.remote); const url=assertRemoteAllowed(remote,policy);
  const cacheMode=input.cacheMode??'normal'; if(cacheMode!=='normal'&&cacheMode!=='bypass') throw new TypeError(`VX design-system remote cache mode '${String(cacheMode)}' is unsupported.`);
  const maxBytes=policy.maxBytes??4*1024*1024;
  const fingerprint=createRemoteRequestFingerprint(requestIdentity(remote,url)); const cacheEnabled=cacheMode==='normal'&&policy.cache!==false; const cachedCandidate=cacheEnabled?readRemoteCache(input.root,fingerprint):undefined; const cached=cachedCandidate?.url===url.toString()&&Buffer.byteLength(cachedCandidate.source,'utf8')<=maxBytes?cachedCandidate:undefined;
  if(policy.offline===true){ if(cacheMode==='bypass') throw new Error('VX_DESIGN_REMOTE_FRESH_REQUIRED: Trust-minting requires a fresh remote HTTP 200 and cannot run in offline/cache mode.'); if(!cached) throw new Error('VX_DESIGN_REMOTE_OFFLINE_CACHE_MISS: Offline remote acquisition requires a previously cached response.'); return fromCache(cached,url.hostname,true); }
  const credentialHeaders=buildRemoteCredentialHeaders(remote,input.env??process.env); const headers:Record<string,string>={Accept:'application/json, application/*+json;q=0.9','User-Agent':'VX-Design-System-Acquisition/1',...credentialHeaders};
  if(cached?.etag) headers['If-None-Match']=cached.etag; else if(cached?.lastModified) headers['If-Modified-Since']=cached.lastModified;
  const rawResponse=await transport.request({url,headers:Object.freeze(headers),timeoutMs:policy.timeoutMs??10_000,maxBytes,allowPrivateNetwork:policy.allowPrivateNetwork===true});
  const response=normalizeTransportResponse(rawResponse,maxBytes);
  if(response.status===304){ if(cacheMode==='bypass') throw new Error('VX_DESIGN_REMOTE_FRESH_REQUIRED: Trust-minting requires a fresh remote HTTP 200; HTTP 304/cache reuse is not accepted.'); if(!cached) throw new Error('VX_DESIGN_REMOTE_304_WITHOUT_CACHE: Remote source returned 304 but no local cache exists.'); return fromCache(cached,url.hostname,false); }
  if(response.status!==200) throw new Error(`VX_DESIGN_REMOTE_HTTP_STATUS: Remote design-system request returned HTTP ${response.status}.`);
  const contentType=response.headers['content-type']; if(!contentType || !isJsonType(contentType)) throw new Error(`VX_DESIGN_REMOTE_CONTENT_TYPE: Remote response must declare a JSON content-type; received '${contentType ?? 'missing'}'.`);
  const contentEncoding=response.headers['content-encoding']; if(contentEncoding && contentEncoding.toLowerCase()!=='identity') throw new Error(`VX_DESIGN_REMOTE_CONTENT_ENCODING: Compressed/encoded remote responses are not accepted by the controlled acquisition boundary.`);
  const source=response.body; const integrity=designSystemSourceIntegrity(source); const record={requestFingerprint:fingerprint,source,sourceIntegrity:integrity,url:url.toString(),status:200,...(response.headers['etag']?{etag:response.headers['etag']}:{}),...(response.headers['last-modified']?{lastModified:response.headers['last-modified']}:{}),fetchedAt:new Date().toISOString()};
  if(cacheEnabled) writeRemoteCache(input.root,record);
  return Object.freeze({source,sourceId:remoteSourceId(fingerprint),requestFingerprint:fingerprint,url:url.toString(),host:url.hostname,fromCache:false,offline:false,status:200,sourceIntegrity:integrity,...(record.etag?{etag:record.etag}:{}),...(record.lastModified?{lastModified:record.lastModified}:{})});
}
function requestIdentity(remote:DesignSystemRemoteSourceConfig,url:URL):unknown { return remote.kind==='figma'?{version:1,kind:'figma',url:url.toString(),authentication:remote.authentication??'figma-token',credentialEnv:remote.credentialEnv}:{version:1,kind:'https',url:url.toString(),credential:remote.credential?{type:remote.credential.type,env:remote.credential.env,...(remote.credential.type==='header'?{header:remote.credential.header}:{})}:null}; }
function fromCache(c:{requestFingerprint:string;source:string;sourceIntegrity:string;url:string;status:number;etag?:string;lastModified?:string},host:string,offline:boolean):RemoteDesignSystemAcquisition{return Object.freeze({source:c.source,sourceId:remoteSourceId(c.requestFingerprint),requestFingerprint:c.requestFingerprint,url:c.url,host,fromCache:true,offline,status:c.status,sourceIntegrity:c.sourceIntegrity,...(c.etag?{etag:c.etag}:{}),...(c.lastModified?{lastModified:c.lastModified}:{})});}
function isJsonType(value:string):boolean{const media=value.split(';',1)[0]?.trim().toLowerCase()??''; return media==='application/json'||media==='text/json'||media.endsWith('+json');}

function normalizeTransportResponse(response: unknown, maxBytes: number): { status: number; body: string; headers: Readonly<Record<string,string>> } {
  if (!response || typeof response !== 'object' || Array.isArray(response)) throw new Error('VX_DESIGN_REMOTE_TRANSPORT_INVALID: Remote transport returned an invalid response object.');
  const proto=Object.getPrototypeOf(response); if(proto!==Object.prototype && proto!==null) throw new Error('VX_DESIGN_REMOTE_TRANSPORT_INVALID: Remote transport response must be a plain object.');
  const descriptors=Object.getOwnPropertyDescriptors(response); for(const [key,descriptor] of Object.entries(descriptors)) if(descriptor.get||descriptor.set) throw new Error(`VX_DESIGN_REMOTE_TRANSPORT_INVALID: Remote transport response field '${key}' cannot be an accessor.`);
  const record=response as { status?: unknown; body?: unknown; headers?: unknown };
  if(!Number.isSafeInteger(record.status) || (record.status as number)<100 || (record.status as number)>599) throw new Error('VX_DESIGN_REMOTE_TRANSPORT_INVALID: Remote transport status must be an integer HTTP status code.');
  if(typeof record.body!=='string') throw new Error('VX_DESIGN_REMOTE_TRANSPORT_INVALID: Remote transport body must be a string.');
  if(Buffer.byteLength(record.body,'utf8')>maxBytes) throw new Error(`VX_DESIGN_REMOTE_BODY_TOO_LARGE: Remote response exceeds the configured ${maxBytes}-byte limit.`);
  const headers=normalizeTransportHeaders(record.headers);
  return Object.freeze({status:record.status as number,body:record.body,headers});
}
function normalizeTransportHeaders(input: unknown): Readonly<Record<string,string>> {
  if(!input || typeof input!=='object' || Array.isArray(input)) throw new Error('VX_DESIGN_REMOTE_TRANSPORT_INVALID: Remote transport headers must be a plain object.');
  const proto=Object.getPrototypeOf(input); if(proto!==Object.prototype && proto!==null) throw new Error('VX_DESIGN_REMOTE_TRANSPORT_INVALID: Remote transport headers must use a plain object prototype.');
  const output=Object.create(null) as Record<string,string>;
  for(const [rawName,descriptor] of Object.entries(Object.getOwnPropertyDescriptors(input))){
    if(descriptor.get||descriptor.set) throw new Error(`VX_DESIGN_REMOTE_TRANSPORT_INVALID: Remote transport header '${rawName}' cannot be an accessor.`);
    const name=rawName.toLowerCase();
    if(!/^[a-z0-9!#$%&'*+.^_`|~-]+$/u.test(name)) throw new Error(`VX_DESIGN_REMOTE_TRANSPORT_INVALID: Remote transport header name '${rawName}' is invalid.`);
    if(typeof descriptor.value!=='string' || descriptor.value.length>8192 || /[\0\r\n]/u.test(descriptor.value)) throw new Error(`VX_DESIGN_REMOTE_TRANSPORT_INVALID: Remote transport header '${rawName}' has an invalid value.`);
    if(Object.prototype.hasOwnProperty.call(output,name)) throw new Error(`VX_DESIGN_REMOTE_TRANSPORT_INVALID: Duplicate remote transport header '${name}'.`);
    output[name]=descriptor.value;
  }
  return Object.freeze(output);
}
