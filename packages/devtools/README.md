# @vx-foundation/devtools

> Framework manual: [`docs/devtools/README.md`](../../docs/devtools/README.md). Normal applications receive the integrated DevTools automatically from `vx dev`; this package README describes package ownership and public tooling boundaries.

Development-only visual inspection protocol and browser DevTools for VX.

> **Stability: experimental.** Published for evaluation. Its API can change or be removed in any release. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

## Runtime role

`vx dev` dynamically loads this package through the generated browser entry and mounts the VX floating status indicator plus the integrated Shadow DOM inspector. Applications do not import or mount the overlay themselves.

The package provides the observational bridge/store used by runtime reactivity, managed data, Router/HMR diagnostics, Render Fabric, performance measurements, and the visual inspector.

The integrated panel covers mounted `.vx` components, reactive dependencies, queries/actions/cache/tags, current route/layouts, resolved SEO, hydration/islands, Visual tokens and matched CSS, accessibility quick auditing, `.vx` source mapping, build participation, PWA Service Worker/manifest/cache/storage inspection, per-resource `Why cached?` provenance, a neutral External Framework inspector with integration/island/hydration diagnostics, HMR, and problems.

Production builds do not install the overlay or development bridge.

## Installation

The framework owns this dependency for normal applications. Tool authors that need the public protocol may install it directly:

```bash
pnpm add @vx-foundation/devtools
```

Import only documented public entrypoints declared by this package. Internal source paths are not part of the compatibility contract.

## PWA tooling

`@vx-foundation/devtools/pwa` exports the read-only `connectPWAInspector()` and `collectPWAInspectorSnapshot()` surfaces. They observe existing VX PWA metadata and the framework-owned Service Worker without registering/updating a worker, requesting permissions, changing Push subscriptions, or mutating Cache Storage.

## Compatibility

- Node.js 22 LTS or 24 LTS
- ESM only
- Public API compatibility is enforced from the frozen VX API baseline

## Security

DevTools payloads are bounded and sanitized, secret-like keys are redacted, development endpoints are same-origin, and the tooling bridge is observational. Report vulnerabilities through the private security advisory channel on the canonical repository.

## License

MIT © 2026 Veelv
