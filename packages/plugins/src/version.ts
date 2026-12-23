import { readFileSync } from 'node:fs';

interface PackageMetadata { version?: unknown }

export function pluginHostFrameworkVersion(): string {
  const metadata = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as PackageMetadata;
  if (typeof metadata.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(metadata.version)) {
    throw new Error('VX plugin host package version is invalid.');
  }
  return metadata.version;
}
