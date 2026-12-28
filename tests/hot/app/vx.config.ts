import { defineConfig } from '@vx-foundation/core';

// A small application served by the dev server, so the browser tests can edit its files while it runs.
export default defineConfig({
  seo: { title: 'Hot update fixture', language: 'en' },
  server: { port: 4190 }
});
