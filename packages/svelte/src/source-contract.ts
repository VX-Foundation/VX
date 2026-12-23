export const SVELTE_SOURCE_EXTENSIONS = Object.freeze(['.svelte'] as const);
export type SvelteSourceExtension = (typeof SVELTE_SOURCE_EXTENSIONS)[number];

export function svelteSourceExtension(file: string): SvelteSourceExtension | undefined {
  const normalized = file.toLowerCase().split(/[?#]/, 1)[0] ?? '';
  return SVELTE_SOURCE_EXTENSIONS.find((extension) => normalized.endsWith(extension));
}

export function assertSvelteSource(file: string): SvelteSourceExtension {
  const extension = svelteSourceExtension(file);
  if (!extension) throw new TypeError(`VX_SVELTE_SOURCE_EXTENSION_UNSUPPORTED: @vx-foundation/svelte owns only .svelte sources; received '${file}'.`);
  return extension;
}
