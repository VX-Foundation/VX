export type PluginCacheMode = 'normal' | 'verify' | 'bypass';

export function resolvePluginCacheMode(value: PluginCacheMode | undefined): PluginCacheMode {
  return value ?? 'normal';
}
