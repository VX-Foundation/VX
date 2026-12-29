import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  adapter: 'node',
  build: {
    targets: ['server'],
    sourceMaps: 'linked',
    incremental: true,
    deterministic: true
  }
});
