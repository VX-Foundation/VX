import fs from 'node:fs';
import path from 'node:path';
import type { DocumentLinkDescriptor } from '@vx-foundation/types';

export interface DocumentLinkManifest {
  version: 1;
  links: readonly DocumentLinkDescriptor[];
}

export function validateDocumentLinks(input: readonly DocumentLinkDescriptor[]): readonly DocumentLinkDescriptor[] {
  const byRel = new Map<string, DocumentLinkDescriptor>();
  for (const value of input) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX document link must be an object.');
    if (value.rel !== 'manifest') throw new TypeError(`VX document link relation '${String(value.rel)}' is not supported.`);
    if (typeof value.href !== 'string' || !/^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]+$/.test(value.href) || value.href.includes('..') || value.href.includes('//')) {
      throw new TypeError(`VX document link href '${String(value.href)}' must be a safe root-relative path without query or fragment.`);
    }
    if (value.crossOrigin !== undefined && value.crossOrigin !== 'anonymous' && value.crossOrigin !== 'use-credentials') throw new TypeError('VX document link crossOrigin is invalid.');
    const normalized = Object.freeze({ rel: value.rel, href: value.href, ...(value.crossOrigin ? { crossOrigin: value.crossOrigin } : {}) });
    const existing = byRel.get(value.rel);
    if (existing && (existing.href !== normalized.href || existing.crossOrigin !== normalized.crossOrigin)) throw new Error(`VX document link relation '${value.rel}' was registered more than once with conflicting values.`);
    byRel.set(value.rel, normalized);
  }
  return Object.freeze([...byRel.values()].sort((a, b) => a.rel.localeCompare(b.rel) || a.href.localeCompare(b.href)));
}

export function writeDocumentLinkManifest(clientDir: string, links: readonly DocumentLinkDescriptor[]): string | undefined {
  const normalized = validateDocumentLinks(links);
  if (normalized.length === 0) return undefined;
  const filePath = path.join(clientDir, 'vx.document-links.json');
  const manifest: DocumentLinkManifest = Object.freeze({ version: 1, links: normalized });
  fs.writeFileSync(filePath, `${JSON.stringify(manifest, null, 2)}\n`);
  return filePath;
}
