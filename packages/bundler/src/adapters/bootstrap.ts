import fs from 'node:fs';
import path from 'node:path';

export interface DeploymentBootstrap {
  clientEntry: string;
  clientEntryIntegrity?: string;
  styleAssets?: readonly Readonly<{ href: string; integrity?: string; crossOrigin?: 'anonymous' }>[];
  icons?: readonly Readonly<{ rel: 'icon' | 'apple-touch-icon'; href: string; type?: string; sizes?: string }>[];
  documentLinks?: readonly Readonly<{ rel: 'manifest'; href: string; crossOrigin?: 'anonymous' | 'use-credentials' }>[];
  resourceHints?: readonly Readonly<Record<string, unknown>>[];
}

export function readDeploymentBootstrap(clientDir: string, clientEntry = '/assets/vx-client.js'): DeploymentBootstrap {
  const assets = readJson(path.join(clientDir, 'vx.assets.json'));
  const hints = readJson(path.join(clientDir, 'vx.hints.json'));
  const iconManifest = readJson(path.join(clientDir, 'vx.icons.json'));
  const documentLinkManifest = readJson(path.join(clientDir, 'vx.document-links.json'));
  const assetRecords = Array.isArray(assets?.['assets']) ? assets['assets'].filter(isRecord) : [];
  const entry = assetRecords.find((record) => record['publicPath'] === clientEntry);
  const entryHints = Array.isArray(hints?.['entry']) ? hints['entry'].filter(isRecord).map((hint) => Object.freeze({ ...hint })) : [];
  const styleAssets = assetRecords
    .filter((record) => record['kind'] === 'css' && typeof record['publicPath'] === 'string')
    .map((record) => Object.freeze({
      href: String(record['publicPath']),
      ...(typeof record['integrity'] === 'string' ? { integrity: record['integrity'] } : {}),
      ...(typeof record['integrity'] === 'string' ? { crossOrigin: 'anonymous' as const } : {})
    }))
    .sort((a, b) => a.href.localeCompare(b.href));
  const icons = Array.isArray(iconManifest?.['icons'])
    ? iconManifest!['icons'].filter(isRecord).map(readIcon).filter((icon): icon is NonNullable<ReturnType<typeof readIcon>> => !!icon)
    : [];
  const documentLinks = Array.isArray(documentLinkManifest?.['links'])
    ? documentLinkManifest!['links'].filter(isRecord).map(readDocumentLink).filter((link): link is NonNullable<ReturnType<typeof readDocumentLink>> => !!link)
    : [];
  return Object.freeze({
    clientEntry,
    ...(typeof entry?.['integrity'] === 'string' ? { clientEntryIntegrity: entry['integrity'] } : {}),
    ...(styleAssets.length ? { styleAssets: Object.freeze(styleAssets) } : {}),
    ...(icons.length ? { icons: Object.freeze(icons) } : {}),
    ...(documentLinks.length ? { documentLinks: Object.freeze(documentLinks) } : {}),
    ...(entryHints.length ? { resourceHints: Object.freeze(entryHints) } : {})
  });
}


function readDocumentLink(value: Record<string, unknown>): Readonly<{ rel: 'manifest'; href: string; crossOrigin?: 'anonymous' | 'use-credentials' }> | undefined {
  if (value['rel'] !== 'manifest' || typeof value['href'] !== 'string' || !value['href'].startsWith('/')) return undefined;
  const crossOrigin = value['crossOrigin'];
  if (crossOrigin !== undefined && crossOrigin !== 'anonymous' && crossOrigin !== 'use-credentials') return undefined;
  return Object.freeze({ rel: 'manifest', href: value['href'], ...(crossOrigin ? { crossOrigin } : {}) });
}

function readIcon(value: Record<string, unknown>): Readonly<{ rel: 'icon' | 'apple-touch-icon'; href: string; type?: string; sizes?: string }> | undefined {
  const rel = value['rel'];
  const href = value['href'];
  if ((rel !== 'icon' && rel !== 'apple-touch-icon') || typeof href !== 'string' || !href.startsWith('/')) return undefined;
  return Object.freeze({
    rel, href,
    ...(typeof value['type'] === 'string' ? { type: value['type'] } : {}),
    ...(typeof value['sizes'] === 'string' ? { sizes: value['sizes'] } : {})
  });
}

function readJson(filePath: string): Record<string, unknown> | undefined {
  if (!fs.existsSync(filePath)) return undefined;
  try { const value: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8')); return isRecord(value) ? value : undefined; }
  catch { return undefined; }
}
function isRecord(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }
