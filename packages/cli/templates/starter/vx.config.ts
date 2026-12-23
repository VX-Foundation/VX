import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  adapter: 'node',
  seo: {
    title: "__VX_PROJECT_TITLE__",
    titleTemplate: "__VX_PROJECT_TITLE_TEMPLATE__",
    description: "__VX_PROJECT_DESCRIPTION__"
  },
  styles: {
    mode: 'static'
  },
  build: {
    targets: ['browser', 'server'],
    sourceMaps: 'linked',
    incremental: true,
    deterministic: true,
    bundleAnalysis: true
  }
});
