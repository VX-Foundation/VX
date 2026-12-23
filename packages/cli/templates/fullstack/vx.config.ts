import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  adapter: 'node',
  styles: {
    mode: 'static'
  },
  build: {
    targets: ['browser', 'server'],
    sourceMaps: 'linked',
    incremental: true,
    deterministic: true
  }
});
