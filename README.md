<p align="center">
  <img src="vx.svg" alt="VX Logo" width="280" />
</p>

# Foundation VX

Foundation VX is a compiler-first, full-stack web framework focused on deterministic execution, direct DOM updates, typed data flows, production SSR, accessibility, secure server boundaries, and portable deployment adapters.

> **Current release line:** `0.4.0` unstable. Publish evaluation builds under `canary` and release candidates under `next`. The `latest` tag is reserved for VX 1.0 after every stabilization criterion is independently satisfied.

> **npm namespace change:** Public packages moved from the legacy `@vx/*` namespace to the VX Foundation-owned `@vx-foundation/*` namespace before the first public release. New code and documentation must use only `@vx-foundation/*` imports.

> **Package tiers:** the path every application takes (language, compiler, runtime, widgets, forms, router, server, bundler, CLI) is the **core** tier and carries the compatibility promise. Every other package is **experimental** and may change in any release. See [`docs/PACKAGE-TIERS.md`](docs/PACKAGE-TIERS.md).

## Highlights

- `.vx` language with compiler-owned diagnostics and source mapping
- fine-grained direct DOM rendering without a Virtual DOM
- deterministic SSR, streaming, hydration recovery, islands, and resumable boundaries
- typed forms, queries, mutations, offline queues, realtime, and optimistic updates
- file-system routing, endpoints, sessions, middleware, security headers, and observability
- browser, server, edge, static, library, and serverless build targets
- official Node, Docker, Static, Cloudflare, Vercel, Netlify, AWS Lambda, Bun, Deno, and generic adapters
- typed design systems, scoped styling, accessibility diagnostics, and runtime audits
- required first-party widgets plus canonical URLs, social metadata, JSON-LD, robots, sitemap, and private-app noindex enforcement
- CLI, Language Server, VS Code tooling, Browser DevTools, packages, signed plugins, testing, fuzzing, and benchmark protocols

## Requirements

- Node.js 22 LTS or 24 LTS
- npm, pnpm, Yarn, or Bun for applications created with VX
- pnpm 11.19.0 through Corepack only for contributing to this monorepo

## Create a project

After the first `next` release is published:

```bash
npm create @vx-foundation/vx@next my-app -- --package-manager npm
pnpm create @vx-foundation/vx@next my-app --package-manager pnpm
yarn create @vx-foundation/vx@next my-app --package-manager yarn
bun create @vx-foundation/vx@next my-app --package-manager bun
```

Choose one command. The generated manifest, engine metadata, README, and next-step commands follow the selected package manager.

Available templates: `basic`, `starter`, `fullstack`, `api`, and `library`.

## Repository development

```bash
corepack enable
corepack prepare pnpm@11.19.0 --activate
pnpm install --frozen-lockfile
pnpm verify
pnpm verify:release-candidate
```

## Release status

VX 0.4 is prepared for GitHub and npm publication, but VX 1.0 remains intentionally blocked until external audit evidence, native public benchmarks, production application evidence, and the required canary/next stabilization period are complete. See [`docs/VX-1.0-READINESS.md`](docs/VX-1.0-READINESS.md).

## Documentation

Official documentation, guides, package references, and framework resources are published at **https://vx.veellv.tech**. Repository-local documents remain available as contributor and release sources.

- [Language specification](docs/spec/README.md)
- [Framework guide](docs/framework/README.md)
- [API reference](docs/api/README.md)
- [Tutorials](docs/tutorials/README.md)
- [Cookbook](docs/cookbook/README.md)
- [Deployment](docs/guides/deployment.md)
- [SEO and search indexing](docs/SEO.md)
- [Favicons and application icons](docs/FAVICONS.md)
- [Security](SECURITY.md)
- [Enterprise governance](docs/ORGANIZATION-GOVERNANCE.md)
- [Enterprise recovery & replicated transparency](docs/ENTERPRISE-GOVERNANCE-RECOVERY.md)
- [Publishing and npm bootstrap](docs/PUBLISHING.md)
- [Git and GitHub bootstrap](docs/GIT-PUBLISHING.md)
- [Contributing](CONTRIBUTING.md)
- [RFC process](rfcs/README.md)

## License

MIT © 2026 Veelv
