import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  site: 'https://vx.veellv.tech',
  adapter: 'static',
  seo: {
    title: 'VX Framework · The Reactive, Compiler-Owned Platform',
    titleTemplate: '{title} · VX',
    description: 'Official documentation for VX, the zero-VDOM, compiler-owned full-stack web framework with unified reactive language, built-in Visual IR styling, and first-party enterprise capabilities.',
    language: 'en'
  },
  build: {
    targets: ['browser', 'server', 'static'],
    deterministic: true,
    reproducible: true
  }
});
