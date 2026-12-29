<p align="center">
  <img src="vx.svg" alt="VX" width="280" />
</p>

<h1 align="center">VX</h1>

<p align="center">
  The full-stack web framework where state, markup, styling and server code live in one file,<br />
  and the compiler checks all of it before anything reaches the browser.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@vx-foundation/core"><img src="https://img.shields.io/npm/v/@vx-foundation/core?label=npm" alt="npm version" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
  <a href="https://github.com/VX-Foundation/VX/actions/workflows/ci.yml"><img src="https://github.com/VX-Foundation/VX/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
</p>

<p align="center">
  <a href="https://vx.veellv.tech">Documentation</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

## A page in VX

```vx
#meta
  title: "Counter"
#end meta

#script
  state count: Int = 0
#end script

#view
  View {
    Title("Counter") { level: 1 }
    Text("Clicked {{ count }} times")
    Button("Add one") { click => count = count + 1 }
  }
#end view
```

Save it as `src/pages/page.vx` and it is the home page: the route comes from the file, the page is rendered on the server, and a click updates only the text that shows the count.

## Getting started

Create a project with the package manager you use:

```bash
npm create @vx-foundation/vx my-app -- --package-manager npm
pnpm create @vx-foundation/vx my-app --package-manager pnpm
yarn create @vx-foundation/vx my-app --package-manager yarn
bun create @vx-foundation/vx my-app --package-manager bun
```

Then start it:

```bash
cd my-app
npm install
npm run dev
```

Choose one command. The generated manifest, engine metadata, README and next-step commands follow the selected package manager.

Available templates: `basic`, `starter`, `fullstack`, `api` and `library`.

Every generated application has the same commands:

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the development server, which updates the page in place when a file is saved |
| `npm run build` | Builds the application for production |
| `npm run preview` | Serves the production build locally |
| `npm run check` | Checks every `.vx` file without building |
| `npm run lint` | Runs the VX diagnostics and the formatting policy |
| `npm run test` | Runs the tests of the project |
| `npm run doctor` | Checks the installation and the versions of the VX packages |

## Why VX

- **One language.** State, markup, styling and server code live in the same `.vx` file, with one set of rules.
- **Errors before the browser.** The compiler checks the whole file, types and accessibility included, and points at the line.
- **Fast by construction.** A change updates the exact part of the page that depends on it. There is no Virtual DOM to compare.
- **The server is included.** File-system routes, endpoints, sessions, middleware, security headers, streaming server rendering and hydration.
- **A small project.** One framework package; everything else is added when the project needs it.
- **Deploys anywhere.** Node, Docker, static hosting, Cloudflare, Vercel, Netlify, AWS Lambda, Bun and Deno.

## What a new project contains

A new project is small. Its `package.json` lists one framework package, `@vx-foundation/core`, and that package brings the `vx` command, the compiler, the router, the runtime and the widgets. Nothing else of the framework has to be listed, installed or kept in step by hand.

| Template | Framework packages it lists |
| --- | --- |
| `basic`, `starter` | `@vx-foundation/core` |
| `fullstack`, `api` | `@vx-foundation/core` and `@vx-foundation/server`, which their own code imports |
| `library` | none of its own: it asks the application that uses it for `@vx-foundation/core` |

Everything else is added when the project needs it, by its short name and at the version of the framework the project already has:

```bash
vx add icons
```

| Extra | What it adds |
| --- | --- |
| `icons` | Font Awesome, Heroicons and Lucide icons, by name |
| `data` | data sources and collections |
| `cache` | cache stores for server rendering |
| `pwa` | installable application and offline support |
| `react`, `vue`, `svelte` | components of that framework inside VX pages |
| `devtools` | the inspector overlay of `vx dev` |
| `testing` | component test helpers |

`icons` is a stable package. The other extras are experimental: they work and are tested with this release, and may change in any release (see [`docs/STABILITY.md`](docs/STABILITY.md)).

A page that uses an icon in a project without the icons package does not build: the build stops and names the package to add. `vx remove` takes an extra out again.

Two commands look after the project over time:

- `vx doctor` checks that the installation is whole and that every VX package is on one version.
- `vx upgrade` takes the project to a newer release. Without `--write` it only prints the plan: the packages whose version changes, the ones removed or added, and the breaking changes between the two releases. See [`docs/migrations/upgrading.md`](docs/migrations/upgrading.md).

## Requirements

- Node.js 22 LTS or 24 LTS
- npm, pnpm, Yarn or Bun for applications created with VX

## Release status

> **Current release line:** `0.4.0` unstable.

VX 0.4 is a 0.x release. A plain install gets it, it is tested and usable, and syntax and APIs can still change from one 0.x release to the next: a breaking change is always an entry marked `**Breaking:**` in the [changelog](CHANGELOG.md), and `vx upgrade` shows it before a project is changed.

- **What a project can count on:** [`docs/STABILITY.md`](docs/STABILITY.md). The packages a project imports (`core`, `server`, `router`, `runtime`, `widgets`, `forms`, `icons`, `create-vx`) are stable; the packages the framework is built from are internal; every other package is experimental. See also [`docs/PACKAGE-TIERS.md`](docs/PACKAGE-TIERS.md).
- **Distribution tags:** a plain install uses `latest`. Evaluation builds go under `canary` and release candidates under `next`.
- **VX 1.0** is published only after an external security audit, public benchmarks, production application evidence and the stabilization period are complete. See [`docs/VX-1.0-READINESS.md`](docs/VX-1.0-READINESS.md).
- **Package names:** every package is published under `@vx-foundation/*`. The earlier `@vx/*` names are not used.

## Documentation

The documentation is published at **https://vx.veellv.tech**. The sources it is written from are in this repository:

- [Tutorials](docs/tutorials/README.md)
- [Framework guide](docs/framework/README.md)
- [Command line](docs/cli/README.md)
- [API reference](docs/api/README.md)
- [Cookbook](docs/cookbook/README.md)
- [Deployment](docs/guides/deployment.md)
- [Upgrading a project](docs/migrations/upgrading.md)
- [Language specification](docs/spec/README.md)

## Contributing

Contributions are welcome. Start with the [contributing guide](CONTRIBUTING.md); changes to the language or the public API go through the [RFC process](rfcs/README.md).

```bash
corepack enable
corepack prepare pnpm@11.19.0 --activate
pnpm install --frozen-lockfile
pnpm verify
```

- **Security:** report a vulnerability privately, as [`SECURITY.md`](SECURITY.md) describes. Do not open a public issue for it.
- **Conduct:** this project follows its [code of conduct](CODE_OF_CONDUCT.md).
- **Maintainers:** the release, publishing and governance documents are in [`docs/`](docs/), starting at [`docs/RELEASE.md`](docs/RELEASE.md).

## License

MIT © 2026 Veelv
