export const VUE_SOURCE_EXTENSIONS = Object.freeze(['.vue'] as const);
export type VueSourceExtension = (typeof VUE_SOURCE_EXTENSIONS)[number];

export function vueSourceExtension(file: string): VueSourceExtension | undefined {
  const normalized = file.toLowerCase().split(/[?#]/, 1)[0] ?? '';
  return VUE_SOURCE_EXTENSIONS.find((extension) => normalized.endsWith(extension));
}

export function assertVueSource(file: string): VueSourceExtension {
  const extension = vueSourceExtension(file);
  if (!extension) {
    throw new TypeError(`VX_VUE_SOURCE_EXTENSION_UNSUPPORTED: @vx-foundation/vue owns only .vue sources; received '${file}'.`);
  }
  return extension;
}
