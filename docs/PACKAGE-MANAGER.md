# Package manager policy

## Framework consumers

VX applications and libraries may use npm, pnpm, Yarn, or Bun. `create-vx` detects the invoking manager, also accepts `--package-manager npm|pnpm|yarn|bun`, and generates matching `packageManager`, engine metadata, README, and next-step commands. Runtime, compiler, CLI, and deployment adapters must not require pnpm in consumer projects.

The policy below applies only to contributors working inside the Foundation VX monorepo. It is not a requirement imposed on applications built with the framework.

Official applications under `apps/*` are also portable fixtures. Their manifests use normal registry semver for `@vx-foundation/*` packages, never `workspace:` or `catalog:` protocols, never pin `packageManager`, and never invoke npm/pnpm/Yarn/Bun from their own scripts. The Foundation monorepo links those semver dependencies back to local workspaces through pnpm workspace policy during framework development. Copying an official app out of the repository must therefore require no manifest rewrite before installing it with a supported package manager.

VX development uses pnpm 11 and keeps one exact toolchain version in the root manifest:

```json
{
  "packageManager": "pnpm@11.19.0",
  "engines": {
    "pnpm": ">=11.19.0 <12"
  }
}
```

`packageManager` is the reproducible toolchain pin used by Corepack and CI. `engines.pnpm` declares the supported pnpm major for environments that manage the executable separately.

## Setup

```bash
corepack enable
corepack prepare pnpm@11.19.0 --activate
pnpm --version
```

The expected version for release work is `11.19.0`. pnpm 11 requires Node.js 22 or newer.

## pnpm 11 configuration

Project settings live in `pnpm-workspace.yaml`:

```yaml
pmOnFail: download
engineStrict: true
strictDepBuilds: true
minimumReleaseAge: 1440

allowBuilds:
  esbuild: true
```

`pmOnFail: download` replaces the removed `packageManagerStrictVersion` setting. When another pnpm version starts in the repository, pnpm downloads and runs the pinned version instead of leaving the workspace in an unsupported state.

pnpm 11 reads only registry and authentication settings from `.npmrc`; pnpm-specific project settings must remain in `pnpm-workspace.yaml`.

## Verification

```bash
pnpm verify:package-manager
```

The verifier checks:

- an exact `packageManager` pin;
- a matching supported-major range in `engines.pnpm`;
- pnpm 11 or newer;
- `pmOnFail`, `engineStrict`, `strictDepBuilds`, and `minimumReleaseAge`;
- the explicit `allowBuilds.esbuild` approval;
- absence of removed pnpm 10 build and strictness settings;
- absence of duplicated pnpm versions in GitHub Actions.
