import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveSiteIcons, writeSiteIconManifest } from '../src/site-icons.js';
import type { AssetManifest } from '../src/assets/types.js';

function fixture(): { root: string; publicDir: string; clientDir: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vx-site-icons-'));
  const publicDir = path.join(root, 'public');
  const clientDir = path.join(root, 'dist', 'client');
  fs.mkdirSync(publicDir, { recursive: true });
  fs.mkdirSync(clientDir, { recursive: true });
  return { root, publicDir, clientDir };
}

function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0);
  bytes.writeUInt32BE(13, 8);
  bytes.write('IHDR', 12, 'ascii');
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

function ico(sizes: readonly number[]): Buffer {
  const directoryBytes = 6 + sizes.length * 16;
  const bytes = Buffer.alloc(directoryBytes + sizes.length);
  bytes.writeUInt16LE(0, 0);
  bytes.writeUInt16LE(1, 2);
  bytes.writeUInt16LE(sizes.length, 4);
  sizes.forEach((size, index) => {
    const entry = 6 + index * 16;
    bytes[entry] = size === 256 ? 0 : size;
    bytes[entry + 1] = size === 256 ? 0 : size;
    bytes[entry + 2] = 0;
    bytes[entry + 3] = 0;
    bytes.writeUInt16LE(1, entry + 4);
    bytes.writeUInt16LE(32, entry + 6);
    bytes.writeUInt32LE(1, entry + 8);
    bytes.writeUInt32LE(directoryBytes + index, entry + 12);
    bytes[directoryBytes + index] = index + 1;
  });
  return bytes;
}

describe('VX public favicon contract', () => {
  it('discovers interoperable SVG, PNG, ICO, sized PNG, and touch icons deterministically', () => {
    const { root, publicDir } = fixture();
    fs.writeFileSync(path.join(publicDir, 'favicon.ico'), ico([32, 256]));
    fs.writeFileSync(path.join(publicDir, 'favicon.png'), png(64, 64));
    fs.writeFileSync(path.join(publicDir, 'favicon-32x32.png'), png(32, 32));
    fs.writeFileSync(path.join(publicDir, 'favicon-192x192.png'), png(192, 192));
    fs.writeFileSync(path.join(publicDir, 'favicon.svg'), '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><path d="M0 0h64v64H0z"/></svg>');
    fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), png(180, 180));

    expect(resolveSiteIcons({ root, publicDir })).toEqual([
      { rel: 'icon', href: '/favicon.ico', type: 'image/vnd.microsoft.icon', sizes: '32x32 256x256' },
      { rel: 'icon', href: '/favicon.png', type: 'image/png', sizes: '64x64' },
      { rel: 'icon', href: '/favicon-32x32.png', type: 'image/png', sizes: '32x32' },
      { rel: 'icon', href: '/favicon-192x192.png', type: 'image/png', sizes: '192x192' },
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml', sizes: 'any' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png', type: 'image/png', sizes: '180x180' }
    ]);
  });

  it('supports explicit user customization without losing a compatibility fallback', () => {
    const { root, publicDir } = fixture();
    fs.mkdirSync(path.join(publicDir, 'brand'), { recursive: true });
    fs.writeFileSync(path.join(publicDir, 'brand', 'mark.svg'), '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"></svg>');
    fs.writeFileSync(path.join(publicDir, 'brand', 'legacy.ico'), ico([32]));
    fs.writeFileSync(path.join(publicDir, 'brand', 'touch.png'), png(256, 256));

    expect(resolveSiteIcons({
      root,
      publicDir,
      favicon: { source: 'brand/mark.svg', fallback: 'brand/legacy.ico', appleTouchIcon: 'brand/touch.png' }
    })).toEqual([
      { rel: 'icon', href: '/brand/legacy.ico', type: 'image/vnd.microsoft.icon', sizes: '32x32' },
      { rel: 'icon', href: '/brand/mark.svg', type: 'image/svg+xml', sizes: 'any' },
      { rel: 'apple-touch-icon', href: '/brand/touch.png', type: 'image/png', sizes: '256x256' }
    ]);
  });

  it('can disable automatic favicon output', () => {
    const { root, publicDir } = fixture();
    fs.writeFileSync(path.join(publicDir, 'favicon.svg'), '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"></svg>');
    expect(resolveSiteIcons({ root, publicDir, favicon: false })).toEqual([]);
  });

  it('rejects assets that would force avoidable browser upscaling or cannot scale safely', () => {
    const first = fixture();
    fs.writeFileSync(path.join(first.publicDir, 'favicon.png'), png(16, 16));
    expect(() => resolveSiteIcons({ root: first.root, publicDir: first.publicDir })).toThrow(/at least 32x32/);

    const second = fixture();
    fs.writeFileSync(path.join(second.publicDir, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    expect(() => resolveSiteIcons({ root: second.root, publicDir: second.publicDir })).toThrow(/viewBox/);

    const third = fixture();
    fs.writeFileSync(path.join(third.publicDir, 'apple-touch-icon.png'), png(128, 128));
    expect(() => resolveSiteIcons({ root: third.root, publicDir: third.publicDir })).toThrow(/at least 180x180/);
  });

  it('uses the immutable production asset selected by the asset manifest', () => {
    const { root, publicDir, clientDir } = fixture();
    fs.writeFileSync(path.join(publicDir, 'favicon.svg'), '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"></svg>');
    const assetManifest = {
      version: 1,
      algorithm: false,
      assets: [],
      bySource: { 'public/favicon.svg': '/favicon.a1b2c3d4.svg' }
    } satisfies AssetManifest;

    const manifestPath = writeSiteIconManifest(clientDir, { root, publicDir, assetManifest });
    expect(JSON.parse(fs.readFileSync(manifestPath, 'utf8'))).toEqual({
      version: 1,
      icons: [{ rel: 'icon', href: '/favicon.a1b2c3d4.svg', type: 'image/svg+xml', sizes: 'any' }]
    });
  });
});
