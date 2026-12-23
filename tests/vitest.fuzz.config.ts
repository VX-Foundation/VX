import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['fuzz/**/*.fuzz.ts'],
    exclude: ['**/node_modules/**', '**/dist/**']
  }
});
