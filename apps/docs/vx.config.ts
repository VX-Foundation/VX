import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  site: 'https://vx.veellv.tech',
  adapter: 'static',
  seo: {
    title: 'VX — the compiler-first web framework',
    titleTemplate: '{title} · VX',
    description: 'Documentation for VX, a compiler-first, full-stack web framework. State, markup, styling and server code live in a single .vx file.',
    language: 'en'
  },
  build: {
    targets: ['browser', 'server', 'static'],
    deterministic: true,
    reproducible: true
  }
});
