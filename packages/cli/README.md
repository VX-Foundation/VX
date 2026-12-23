# @vx-foundation/cli

CLI for VX Framework

The complete command manual lives in `docs/cli/` and is published by the official documentation application under `/cli`. The command reference is verified against `src/cli.ts` so documentation changes with the public CLI surface.

> VX 0.2 is an unstable release line. Use the `next` dist-tag for evaluated release candidates and review migration notes before upgrading.

## Installation

Add `@vx-foundation/cli@next` as a development dependency with npm, pnpm, Yarn, or Bun. Run the `vx` binary through the selected manager; the CLI detects project lockfiles for dependency, test, and publish commands.


Project creation defaults to Pure VX. `vx new`, `vx create`, and `vx init` accept `--external-framework` for a single official optional external-island integration; concrete runtime/compiler/tooling dependencies remain owned by that optional library.

## Compatibility

- Node.js 22 LTS or 24 LTS
- ESM only
- Public API compatibility is enforced from the frozen VX API baseline

## Security

Report vulnerabilities through the private security advisory channel on the canonical repository. Do not disclose exploit details in public issues.

## License

MIT © 2026 Veelv
