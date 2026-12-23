import { createHash, timingSafeEqual } from 'node:crypto';
import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, resolve, sep } from 'node:path';
import type { DesignAssetIR, DesignSystemIR, DesignSystemSecurityConfig } from '@vx-foundation/types';
import { readVerifiedBytesWithin, readVerifiedProjectBytes } from './filesystem.js';

export const MAX_DESIGN_SYSTEM_ASSET_BYTES = 64 * 1024 * 1024;

export interface VerifiedDesignSystemAsset {
  readonly name: string;
  readonly sourceKind: DesignAssetIR['source']['kind'];
  readonly path: string;
  readonly bytes: number;
  readonly integrity?: string;
  readonly kind: DesignAssetIR['kind'];
  readonly mediaType?: string;
  readonly publicPath: string;
}

export interface VerifyDesignSystemAssetsInput {
  root: string;
  system: Readonly<DesignSystemIR>;
  policy?: DesignSystemSecurityConfig;
  maxAssetBytes?: number;
}

/**
 * Verifies declared design-system asset bytes against SRI metadata.
 * Integrity is always enforced when declared. `requireAssetIntegrity` additionally
 * makes SRI mandatory for every asset, which strict enterprise profiles project.
 */
export function verifyDesignSystemAssets(input: VerifyDesignSystemAssetsInput): readonly VerifiedDesignSystemAsset[] {
  const maxBytes = boundedMaxBytes(input.maxAssetBytes ?? MAX_DESIGN_SYSTEM_ASSET_BYTES);
  const output: VerifiedDesignSystemAsset[] = [];
  const requireIntegrity = input.policy?.requireAssetIntegrity === true;

  for (const [name, asset] of Object.entries(input.system.assets ?? {}).sort(([left], [right]) => left.localeCompare(right))) {
    if (!asset.integrity) {
      if (requireIntegrity) throw new Error(`VX_DESIGN_ASSET_INTEGRITY_REQUIRED: Design-system asset '${name}' must declare SRI integrity metadata.`);
      continue;
    }

    const verified = asset.source.kind === 'project'
      ? readProjectAsset(input.root, name, asset, maxBytes)
      : readPackageAsset(input.root, name, asset, maxBytes);

    verifySri(name, verified.bytes, asset.integrity);
    output.push(Object.freeze({
      name,
      sourceKind: asset.source.kind,
      path: verified.path,
      bytes: verified.bytes.byteLength,
      integrity: asset.integrity,
      kind: asset.kind,
      ...(asset.mediaType ? { mediaType: asset.mediaType } : {}),
      publicPath: designAssetPublicPath(name, verified.path, verified.bytes)
    }));
  }

  return Object.freeze(output);
}

function readProjectAsset(root: string, name: string, asset: DesignAssetIR, maxBytes: number): { path: string; bytes: Buffer } {
  const result = readVerifiedProjectBytes(root, asset.source.path, maxBytes, `VX design-system asset '${name}'`, true);
  if (!result) throw new Error(`VX_DESIGN_ASSET_MISSING: Design-system asset '${name}' is missing.`);
  return result;
}

function readPackageAsset(root: string, name: string, asset: DesignAssetIR, maxBytes: number): { path: string; bytes: Buffer } {
  const packageName = asset.source.package;
  if (!packageName) throw new Error(`VX_DESIGN_ASSET_PACKAGE_REQUIRED: Package asset '${name}' is missing its package identity.`);
  const packageRoot = resolvePackageRoot(root, packageName);
  const target = resolve(packageRoot, asset.source.path);
  assertWithin(target, packageRoot, `VX design-system package asset '${name}'`);
  const result = readVerifiedBytesWithin(packageRoot, target, maxBytes, `VX design-system package asset '${name}'`, true);
  if (!result) throw new Error(`VX_DESIGN_ASSET_MISSING: Design-system package asset '${name}' is missing.`);
  return result;
}

function resolvePackageRoot(root: string, packageName: string): string {
  const projectRoot = realpathSync(resolve(root));
  const require = createRequire(resolve(projectRoot, 'package.json'));
  let marker: string | undefined;
  try {
    marker = require.resolve(`${packageName}/package.json`);
  } catch {
    let entry: string;
    try { entry = require.resolve(packageName); }
    catch { throw new Error(`VX_DESIGN_ASSET_PACKAGE_NOT_FOUND: Package '${packageName}' could not be resolved from the project.`); }
    marker = findPackageMarker(entry);
  }
  if (!marker) throw new Error(`VX_DESIGN_ASSET_PACKAGE_NOT_FOUND: Package '${packageName}' has no resolvable package root.`);
  const markerStats = lstatSync(marker);
  if (markerStats.isSymbolicLink() || !markerStats.isFile()) throw new Error(`VX_DESIGN_ASSET_PACKAGE_UNSAFE: Package '${packageName}' metadata is not a regular file.`);
  return realpathSync(dirname(marker));
}

function findPackageMarker(entryInput: string): string | undefined {
  let current = dirname(realpathSync(entryInput));
  for (let depth = 0; depth < 64; depth += 1) {
    const marker = resolve(current, 'package.json');
    if (existsSync(marker)) return realpathSync(marker);
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return undefined;
}


function designAssetPublicPath(name: string, sourcePath: string, bytes: Buffer): string {
  const extension = extname(sourcePath).toLowerCase().replace(/[^.a-z0-9]/gu, '');
  const safeName = basename(name).replace(/[^A-Za-z0-9_.-]+/gu, '-').replace(/^[-.]+|[-.]+$/gu, '') || 'asset';
  const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 20);
  return `/assets/vx-design/${safeName}-${digest}${extension}`;
}

function verifySri(name: string, bytes: Buffer, integrity: string): void {
  const match = /^(sha256|sha384|sha512)-([A-Za-z0-9+/]+={0,2})$/u.exec(integrity);
  if (!match) throw new Error(`VX_DESIGN_ASSET_INTEGRITY_INVALID: Design-system asset '${name}' has invalid SRI metadata.`);
  const algorithm = match[1]!;
  const expected = Buffer.from(match[2]!, 'base64');
  const actual = createHash(algorithm).update(bytes).digest();
  if (expected.byteLength !== actual.byteLength || !timingSafeEqual(expected, actual)) {
    throw new Error(`VX_DESIGN_ASSET_INTEGRITY_MISMATCH: Design-system asset '${name}' does not match its declared SRI integrity.`);
  }
}

function boundedMaxBytes(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > 256 * 1024 * 1024) throw new TypeError('VX design-system asset byte limit must be between 1 and 268435456 bytes.');
  return value;
}

function assertWithin(path: string, root: string, label: string): void {
  if (path !== root && !path.startsWith(`${root}${sep}`)) throw new Error(`${label} escapes its package root.`);
}
