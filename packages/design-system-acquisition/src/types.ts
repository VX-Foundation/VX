import type { DesignSystemRemoteSecurityConfig, DesignSystemRemoteSourceConfig } from '@vx-foundation/types';

export const REMOTE_ACQUISITION_PIPELINE_VERSION = 1 as const;

export type RemoteDesignSystemCacheMode = 'normal' | 'bypass';

export interface RemoteDesignSystemAcquisition {
  source: string;
  sourceId: string;
  requestFingerprint: string;
  url: string;
  host: string;
  fromCache: boolean;
  offline: boolean;
  status: number;
  sourceIntegrity: string;
  etag?: string;
  lastModified?: string;
}

export interface RemoteAcquisitionEnvironment {
  readonly [name: string]: string | undefined;
}

export interface RemoteAcquireInput {
  root: string;
  remote: DesignSystemRemoteSourceConfig;
  policy: DesignSystemRemoteSecurityConfig;
  env?: RemoteAcquisitionEnvironment;
  /** Cache is an optimization only. 'bypass' requires a fresh HTTP 200 and neither reads nor writes remote cache. */
  cacheMode?: RemoteDesignSystemCacheMode;
}

export interface RemoteHttpRequest {
  url: URL;
  headers: Readonly<Record<string, string>>;
  timeoutMs: number;
  maxBytes: number;
  allowPrivateNetwork: boolean;
}

export interface RemoteHttpResponse {
  status: number;
  body: string;
  headers: Readonly<Record<string, string>>;
}

export interface RemoteHttpTransport {
  request(input: RemoteHttpRequest): Promise<RemoteHttpResponse>;
}
