import { defineConfig } from 'vitest/config';

// Island tests mount real components, which needs Svelte's browser build rather than its server build.
export default defineConfig({ resolve: { conditions: ['browser'] } });
