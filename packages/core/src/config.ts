import { createJiti } from 'jiti';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { StyleConfig, VXConfig } from '@vx-foundation/types';
import { fileURLToPath } from 'node:url';
import { normalizeSEOConfig } from '@vx-foundation/seo';
import { validateDesignSystemSecurityConfig } from '@vx-foundation/design-system-security';
import { applyOrganizationPolicy, loadOrganizationPolicy } from '@vx-foundation/governance';

/**
 * Type helper to provide autocomplete and type checking for VX configuration.
 *
 * @param config - The user-provided partial configuration.
 * @returns The same configuration, strictly typed.
 */
export function defineConfig(config: Partial<VXConfig>): Partial<VXConfig> {
  return config;
}

/**
 * Dynamically resolves and loads the project's `vx.config.ts` or `vx.config.js`.
 * Applies default fallback values if the file is absent or properties are missing.
 *
 * @param root - The absolute path to the project root directory. Defaults to `process.cwd()`.
 * @returns A fully resolved `VXConfig` object.
 */
export async function loadConfig(root: string = process.cwd()): Promise<VXConfig> {
  // No on-disk transpile cache: it lives in a temporary folder shared by every project and vx process on
  // the machine, and the configuration is read once per run, so there is nothing to gain from it.
  const jiti = createJiti(fileURLToPath(import.meta.url), { fsCache: false, moduleCache: false });
  const configPath = ['vx.config.ts', 'vx.config.mts', 'vx.config.js', 'vx.config.mjs']
    .map((candidate) => resolve(root, candidate))
    .find((candidate) => existsSync(candidate));
  let rawConfig: Partial<VXConfig> = {};
  if (configPath) {
    const imported: unknown = await jiti.import(configPath, { default: true });
    if (!imported || typeof imported !== 'object' || Array.isArray(imported)) {
      throw new TypeError(`VX configuration '${configPath}' must export an object.`);
    }
    rawConfig = imported as Partial<VXConfig>;
  }
  const projectDesignSecurity = rawConfig.designSystemSecurity ? validateDesignSystemSecurityConfig(rawConfig.designSystemSecurity) : undefined;
  const governance = loadOrganizationPolicy(root, rawConfig.organizationPolicy);
  const effective = governance ? applyOrganizationPolicy({ ...(rawConfig.plugins ? { plugins: rawConfig.plugins } : {}), ...(projectDesignSecurity ? { designSystems: projectDesignSecurity } : {}), governance }) : undefined;

  return {
    root,
    srcDir: rawConfig.srcDir ?? 'src',
    outDir: rawConfig.outDir ?? 'dist',
    ...(rawConfig.site ? { site: rawConfig.site } : {}),
    ...(rawConfig.favicon !== undefined ? { favicon: rawConfig.favicon } : {}),
    styles: Array.isArray(rawConfig.styles)
      ? { mode: 'static', files: rawConfig.styles }
      : {
          mode: (rawConfig.styles && !Array.isArray(rawConfig.styles) ? (rawConfig.styles as StyleConfig).mode : undefined) ?? 'static',
          files: (rawConfig.styles && !Array.isArray(rawConfig.styles) ? (rawConfig.styles as StyleConfig).files : undefined) ?? []
        },
    ...(rawConfig.designSystem ? { designSystem: rawConfig.designSystem } : {}),
    ...(rawConfig.designSystemProvider ? { designSystemProvider: rawConfig.designSystemProvider } : {}),
    ...(effective ? { designSystemSecurity: validateDesignSystemSecurityConfig(effective.designSystems) } : projectDesignSecurity ? { designSystemSecurity: projectDesignSecurity } : {}),
    ...(rawConfig.organizationPolicy ? { organizationPolicy: rawConfig.organizationPolicy } : {}),
    server: {
      port: rawConfig.server?.port ?? 4000,
      strictPort: rawConfig.server?.strictPort ?? false,
      ...(rawConfig.server?.host !== undefined ? { host: rawConfig.server.host } : {}),
      https: rawConfig.server?.https ?? false
    },
    adapter: rawConfig.adapter ?? 'node',
    integrations: rawConfig.integrations ?? [],
    ...(rawConfig.build ? { build: rawConfig.build } : {}),
    ...(effective ? { plugins: effective.plugins } : rawConfig.plugins ? { plugins: rawConfig.plugins } : {}),
    seo: normalizeSEOConfig(rawConfig.seo === false ? false : {
      ...rawConfig.seo,
      ...(rawConfig.site && !rawConfig.seo?.siteUrl ? { siteUrl: rawConfig.site } : {})
    }),
    experimental: rawConfig.experimental ?? {}
  };
}
