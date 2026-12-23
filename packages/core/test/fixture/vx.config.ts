import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  adapter: 'static',
  integrations: [{ name: '@vx-foundation/plugins/sitemap', options: { site: 'https://example.com' } }],
  plugins: {
    grants: {
      '@vx-foundation/plugins/sitemap': {
        capabilities: ['build', 'emit-file'],
        permissions: ['read-project', 'write-output'],
        projectRead: ['dist/vx.routes.json'],
        outputWrite: ['sitemap.xml']
      }
    }
  }
});
