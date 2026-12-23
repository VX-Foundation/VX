# PWA examples

These examples are source-level references for the public `@vx-foundation/pwa` API.

- `production-config.ts` shows explicit package activation, exact Plugin API grant, bounded runtime caching, Router-aware offline fallback, prompt-based updates and capability-gated Background Sync with the mandatory foreground fallback.
- `install-controller.ts` shows application-owned install UX. It never opens a prompt during import or initialization; `pwa.install()` is called only from a user click.

The canonical behavior and limitations are documented under `docs/pwa/` and mirrored at `/pwa` in `apps/docs`.
