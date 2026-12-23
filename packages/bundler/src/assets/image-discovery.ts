import fs from 'node:fs';
import path from 'node:path';
import { parse } from '@vx-foundation/language';
import type { PropBindingNode, ViewNode, WidgetNode } from '@vx-foundation/types';
import { inspectAssetMetadata } from './metadata.js';
import type { ResponsiveImageRequest } from './types.js';

const DEFAULT_WIDTHS = Object.freeze([320, 480, 640, 768, 1024, 1280, 1600, 1920]);
const SUPPORTED_SOURCE_EXTENSIONS = new Set(['.avif', '.gif', '.jpeg', '.jpg', '.png', '.webp']);

export interface DiscoverResponsiveImagesOptions {
  root: string;
  srcDir: string;
  publicDir: string;
}

/**
 * Discovers literal public Image sources that explicitly opt into responsive
 * optimization. Dynamic/remote expressions are intentionally left to the
 * runtime/remote-image policy layer instead of being guessed at build time.
 */
export function discoverResponsiveImageRequests(options: DiscoverResponsiveImagesOptions): readonly ResponsiveImageRequest[] {
  const root = path.resolve(options.root);
  const sourceRoot = path.resolve(root, options.srcDir);
  const publicRoot = path.resolve(root, options.publicDir);
  if (!fs.existsSync(sourceRoot)) return Object.freeze([]);

  const requests = new Map<string, ResponsiveImageRequest>();
  for (const filePath of walkVXFiles(sourceRoot)) {
    const source = fs.readFileSync(filePath, 'utf8');
    const parsed = parse(source, filePath);
    if (parsed.diagnostics.some((diagnostic) => diagnostic.severity === 'error')) continue;
    for (const block of parsed.ast.blocks) {
      if (block.kind !== 'ViewBlock') continue;
      visit(block.children, (node) => {
        if (node.tagName !== 'Image' || !literalBoolean(property(node, 'responsive')?.expression.text)) return;
        const sourceLiteral = literalString(property(node, 'src')?.expression.text);
        if (!sourceLiteral || !sourceLiteral.startsWith('/') || sourceLiteral.includes('?') || sourceLiteral.includes('#')) return;
        const relativePublic = sourceLiteral.replace(/^\/+/, '');
        if (!relativePublic || relativePublic.split('/').includes('..')) return;
        const absoluteSource = path.resolve(publicRoot, relativePublic);
        if (absoluteSource !== publicRoot && !absoluteSource.startsWith(`${publicRoot}${path.sep}`)) return;
        if (!fs.existsSync(absoluteSource) || !fs.statSync(absoluteSource).isFile()) return;
        if (!SUPPORTED_SOURCE_EXTENSIONS.has(path.extname(absoluteSource).toLowerCase())) return;

        const bytes = fs.readFileSync(absoluteSource);
        const metadata = inspectAssetMetadata(absoluteSource, bytes);
        const sourceWidth = metadata?.width;
        const widths = sourceWidth
          ? [...DEFAULT_WIDTHS.filter((width) => width < sourceWidth), sourceWidth]
          : [...DEFAULT_WIDTHS];
        const sourcePath = path.relative(root, absoluteSource).split(path.sep).join('/');
        const placeholder = literalString(property(node, 'placeholder')?.expression.text) ?? 'blur';
        requests.set(sourcePath, Object.freeze({
          sourcePath,
          widths: Object.freeze([...new Set(widths)].sort((a, b) => a - b)),
          formats: Object.freeze(['webp']),
          quality: 82,
          ...(placeholder === 'blur' ? { placeholder: 'blur' as const } : {})
        }));
      });
    }
  }
  return Object.freeze([...requests.values()].sort((a, b) => a.sourcePath.localeCompare(b.sourcePath)));
}

function visit(nodes: readonly ViewNode[], callback: (node: WidgetNode) => void): void {
  for (const node of nodes) {
    if (node.kind === 'Widget') {
      callback(node);
      visit(node.children, callback);
      for (const region of node.contentRegions) visit(region.children, callback);
      continue;
    }
    if (node.kind === 'IfBlock') {
      for (const branch of node.branches) visit(branch.children, callback);
      continue;
    }
    if (node.kind === 'WhenBlock') {
      for (const branch of node.branches) visit(branch.children, callback);
      if (node.fallback) visit(node.fallback, callback);
      continue;
    }
    if (node.kind === 'KeyedCollection') {
      visit(node.children, callback);
      for (const fallback of node.fallbacks) visit(fallback.children, callback);
    }
  }
}

function property(node: WidgetNode, name: string): PropBindingNode | undefined {
  return node.properties.find((candidate): candidate is PropBindingNode => candidate.kind === 'PropBinding' && candidate.name === name);
}

function literalBoolean(source: string | undefined): boolean {
  return source?.trim() === 'true';
}

function literalString(source: string | undefined): string | undefined {
  const value = source?.trim();
  if (!value || value.length < 2) return undefined;
  const quote = value[0];
  if ((quote !== '"' && quote !== "'") || value.at(-1) !== quote) return undefined;
  const body = value.slice(1, -1);
  if (body.includes('\\')) {
    if (quote === '"') {
      try { return JSON.parse(value) as string; } catch { return undefined; }
    }
    return body.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
  }
  return body;
}

function walkVXFiles(root: string): string[] {
  const output: string[] = [];
  const stack = [root];
  while (stack.length) {
    const current = stack.pop()!;
    const entries = fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile() && entry.name.endsWith('.vx')) output.push(full);
    }
  }
  return output.sort();
}
