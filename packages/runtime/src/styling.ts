import type { Cleanup } from './dom.js';

export type StyleLayer = 'reset' | 'tokens' | 'base' | 'components' | 'utilities' | 'overrides';
export interface StyleChunk { id: string; cssText: string; layer?: StyleLayer; critical?: boolean; media?: string; container?: string; dependencies?: readonly string[]; }
export interface StyleManifest { chunks: readonly StyleChunk[]; used: readonly string[]; criticalCss: string; deferredCss: string; }

const installed = new WeakMap<Document | ShadowRoot, Map<string, { count: number; node: HTMLStyleElement }>>();

export function scopeCss(cssText: string, scopeId: string): string {
  const selector = `[data-vx-scope="${escapeCss(scopeId)}"]`;
  const scoped = (list: string): string => list.split(',').map((item) => `${selector} ${item.trim()}`).join(',');
  // A rule starts at the beginning of the text or right after a `}`; its selectors go up to the next
  // `{`. The text is read once: a pattern doing the same shared the white space between two of its
  // parts, and the time grew with the square of the length of a long run of it.
  let result = '';
  let copied = 0;
  let search = 0;
  let atStart = true;
  for (;;) {
    const close = atStart ? -1 : cssText.indexOf('}', search);
    if (!atStart && close === -1) break;
    const afterPrefix = close + 1;
    let first = afterPrefix;
    while (isSpace(cssText[first])) first += 1;
    const char = cssText[first];
    const startsSelector = char !== undefined && char !== '@' && char !== '}' && char !== '{';
    // Without a selector right there, the white space before it is taken as one.
    const listStart = startsSelector ? first : first > afterPrefix ? first - 1 : -1;
    if (listStart === -1) {
      search = afterPrefix;
      atStart = false;
      continue;
    }
    const open = cssText.indexOf('{', listStart + 1);
    if (open === -1) break;
    result += `${cssText.slice(copied, afterPrefix)}${scoped(cssText.slice(listStart, open))}{`;
    copied = open + 1;
    search = open + 1;
    atStart = false;
  }
  return result + cssText.slice(copied);
}

export function createCssModule(cssText: string, moduleId: string): { cssText: string; classes: Readonly<Record<string, string>> } {
  const classes: Record<string, string> = {};
  const transformed = cssText.replace(/\.([_a-zA-Z]+[_a-zA-Z0-9-]*)/g, (_match, name: string) => {
    const scoped = classes[name] ?? `${name}_${stableHash(`${moduleId}:${name}`).slice(0, 7)}`;
    classes[name] = scoped;
    return `.${scoped}`;
  });
  return { cssText: transformed, classes: Object.freeze(classes) };
}

export function installStyleChunk(root: Document | ShadowRoot, chunk: StyleChunk, nonce?: string): Cleanup {
  let registry = installed.get(root); if (!registry) { registry = new Map(); installed.set(root, registry); }
  const existing = registry.get(chunk.id); if (existing) { existing.count++; return () => release(registry!, chunk.id); }
  const node = (root instanceof Document ? root : root.ownerDocument).createElement('style');
  node.dataset['vxStyle'] = chunk.id; if (nonce) node.nonce = nonce;
  node.textContent = wrapChunk(chunk);
  (root instanceof Document ? root.head : root).appendChild(node);
  registry.set(chunk.id, { count: 1, node });
  return () => release(registry!, chunk.id);
}

export function extractStyles(chunks: readonly StyleChunk[], used: ReadonlySet<string>): StyleManifest {
  const selected = includeDependencies(chunks, used);
  const critical = selected.filter((chunk) => chunk.critical).map(wrapChunk).join('\n');
  const deferred = selected.filter((chunk) => !chunk.critical).map(wrapChunk).join('\n');
  return Object.freeze({ chunks: selected, used: [...used].sort(), criticalCss: critical, deferredCss: deferred });
}

export function eliminateDeadStyles(chunks: readonly StyleChunk[], used: ReadonlySet<string>): readonly StyleChunk[] { return includeDependencies(chunks, used); }
export function splitStyleChunks(chunks: readonly StyleChunk[], routeUsage: Readonly<Record<string, readonly string[]>>): Readonly<Record<string, StyleManifest>> {
  return Object.freeze(Object.fromEntries(Object.entries(routeUsage).map(([route, ids]) => [route, extractStyles(chunks, new Set(ids))])));
}

export function serializeKeyframes(name: string, frames: Readonly<Record<string, Readonly<Record<string, string | number>>>>): string {
  if (!/^[-_a-zA-Z][-_a-zA-Z0-9]*$/.test(name)) throw new TypeError('Invalid keyframe name.');
  return `@keyframes ${name}{${Object.entries(frames).map(([offset, declarations]) => `${offset}{${Object.entries(declarations).map(([property, value]) => `${toKebab(property)}:${String(value)}`).join(';')}}`).join('')}}`;
}

function includeDependencies(chunks: readonly StyleChunk[], used: ReadonlySet<string>): readonly StyleChunk[] {
  const byId = new Map(chunks.map((chunk) => [chunk.id, chunk])); const selected = new Set<string>();
  const add = (id: string): void => { if (selected.has(id)) return; const chunk = byId.get(id); if (!chunk) return; selected.add(id); chunk.dependencies?.forEach(add); };
  used.forEach(add); return chunks.filter((chunk) => selected.has(chunk.id));
}
function wrapChunk(chunk: StyleChunk): string {
  let css = chunk.cssText; if (chunk.container) css = `@container ${chunk.container}{${css}}`; if (chunk.media) css = `@media ${chunk.media}{${css}}`; if (chunk.layer) css = `@layer vx.${chunk.layer}{${css}}`; return css;
}
function release(registry: Map<string, { count: number; node: HTMLStyleElement }>, id: string): void { const entry = registry.get(id); if (!entry) return; if (--entry.count === 0) { entry.node.remove(); registry.delete(id); } }
function escapeCss(value: string): string { return value.replace(/["\\]/g, '\\$&'); }
function toKebab(value: string): string { return value.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`); }
function stableHash(value: string): string { let hash = 2166136261; for (let index = 0; index < value.length; index++) { hash ^= value.charCodeAt(index); hash = Math.imul(hash, 16777619); } return (hash >>> 0).toString(36); }

function isSpace(char: string | undefined): boolean {
  return char !== undefined && /\s/.test(char);
}
