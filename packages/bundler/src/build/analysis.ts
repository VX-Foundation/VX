import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, gzip } from 'node:zlib';
import type { BuildTarget } from '@vx-foundation/types';
import { fileHash } from './fingerprint.js';
import type { BuildArtifact, BundleAnalysis, NormalizedBuildOptions } from './types.js';

const gzipAsync = promisify(gzip);
const brotliAsync = promisify(brotliCompress);
// Compression runs outside the main thread; a few files at a time keeps memory bounded.
const COMPRESSION_BATCH = 8;

/**
 * Measures every file of the build: size, gzip size, brotli size and hash.
 * The compressed sizes use the strongest settings, as a static host would; that is slow, so the
 * files are compressed in parallel.
 */
export async function analyzeBuild(options: NormalizedBuildOptions): Promise<BundleAnalysis> {
  const artifacts: BuildArtifact[] = [];
  const pending: { relative: string; content: Buffer; target: BuildArtifact['target'] }[] = [];
  for (const [directory, target] of targetDirectories(options.outDir)) {
    if (!fs.existsSync(directory)) continue;
    for (const filePath of walk(directory)) {
      let content: Buffer;
      try {
        if (!fs.existsSync(filePath)) continue;
        content = fs.readFileSync(filePath);
      } catch {
        continue;
      }
      const relative = path.relative(options.outDir, filePath).split(path.sep).join('/');
      pending.push({ relative, content, target });
    }
  }
  for (let start = 0; start < pending.length; start += COMPRESSION_BATCH) {
    artifacts.push(...await Promise.all(pending.slice(start, start + COMPRESSION_BATCH).map(async ({ relative, content, target }) => {
      const [gzipped, brotli] = await Promise.all([gzipAsync(content, { level: 9 }), brotliAsync(content)]);
      return Object.freeze({
        path: relative,
        bytes: content.byteLength,
        gzipBytes: gzipped.byteLength,
        brotliBytes: brotli.byteLength,
        hash: fileHash(content),
        kind: classifyArtifact(relative),
        target
      });
    })));
  }
  artifacts.sort((a, b) => a.path.localeCompare(b.path));
  const violations = validateChunkPolicy(artifacts, options);
  const totals: Record<string, { bytes: number; gzipBytes: number; brotliBytes: number; files: number }> = Object.create(null);
  for (const artifact of artifacts) {
    const key = artifact.target;
    const total = totals[key] ??= { bytes: 0, gzipBytes: 0, brotliBytes: 0, files: 0 };
    total.bytes += artifact.bytes; total.gzipBytes += artifact.gzipBytes; total.brotliBytes += artifact.brotliBytes; total.files++;
  }
  return Object.freeze({ version: 1, totals: Object.freeze(totals), artifacts: Object.freeze(artifacts), violations: Object.freeze(violations) });
}

export function writeBundleAnalysis(outDir: string, analysis: BundleAnalysis): string {
  const filePath = path.join(outDir, 'vx.bundle-analysis.json');
  fs.writeFileSync(filePath, `${JSON.stringify(analysis, null, 2)}\n`);
  return filePath;
}

function validateChunkPolicy(artifacts: readonly BuildArtifact[], options: NormalizedBuildOptions): string[] {
  const chunks = artifacts.filter((artifact) => artifact.target === 'browser' && (artifact.kind === 'entry' || artifact.kind === 'chunk'));
  const violations: string[] = [];
  if (chunks.length > options.chunkPolicy.maxChunkCount) violations.push(`Chunk count ${chunks.length} exceeds ${options.chunkPolicy.maxChunkCount}.`);
  for (const chunk of chunks) {
    if (chunk.bytes > options.chunkPolicy.maxChunkBytes) violations.push(`${chunk.path} is ${chunk.bytes} bytes and exceeds maxChunkBytes ${options.chunkPolicy.maxChunkBytes}.`);
    if (chunk.kind === 'entry' && chunk.bytes > options.chunkPolicy.maxInitialBytes) violations.push(`${chunk.path} exceeds maxInitialBytes ${options.chunkPolicy.maxInitialBytes}.`);
    if (chunk.kind === 'chunk' && chunk.bytes > options.chunkPolicy.maxAsyncBytes) violations.push(`${chunk.path} exceeds maxAsyncBytes ${options.chunkPolicy.maxAsyncBytes}.`);
  }
  if (options.chunkPolicy.enforce && violations.length) throw new AggregateError(violations.map((message) => new Error(message)), 'VX chunk policy failed.');
  return violations;
}

function targetDirectories(outDir: string): Array<[string, BuildTarget | 'deployment']> {
  const entries: ReadonlyArray<readonly [string, BuildTarget | 'deployment']> = [
    ['client', 'browser'], ['server', 'server'], ['edge', 'edge'], ['static', 'static'], ['library', 'library'], ['deploy', 'deployment']
  ];
  return entries.map(([directory, target]) => [path.join(outDir, directory), target]);
}
function classifyArtifact(relative: string): BuildArtifact['kind'] {
  if (relative.startsWith('deploy/')) return 'adapter';
  if (/vx-(?:client|server|edge)|server\.mjs|worker\.mjs|handler\.mjs/.test(relative)) return 'entry';
  if (/\/chunks\//.test(relative) || /assets\/.*\.(?:m?js)$/.test(relative)) return 'chunk';
  if (/\.json$/.test(relative)) return 'manifest';
  return 'asset';
}
function walk(directory: string): string[] {
  if (!fs.existsSync(directory)) return [];
  const output: string[] = [], stack = [directory];
  while (stack.length) {
    const current = stack.pop()!;
    if (!fs.existsSync(current)) continue;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full); else if (entry.isFile()) output.push(full);
    }
  }
  return output.sort();
}
