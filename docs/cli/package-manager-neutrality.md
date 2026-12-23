# Package-manager neutrality

VX does not require generated applications to use pnpm. The scaffolder recognizes:

```text
npm
pnpm
yarn
bun
```

## Scaffolding detection

For `vx new`/`vx create`, package-manager detection reads `npm_config_user_agent` and uses npm as the neutral fallback when it cannot identify the invoker.

The interactive prompt lets the user select any of the four managers explicitly. `--package-manager <pm>` bypasses that selection.

## Generated manifest

Raw templates do not contain a fixed package-manager field. At scaffold time VX records the selected manager and a manager-specific engine:

```text
npm   → packageManager npm@10.8.0, engine npm >=10.0.0
pnpm  → packageManager pnpm@11.19.0, engine pnpm >=11.19.0 <12
yarn  → packageManager yarn@1.22.22, engine yarn >=1.22.0
bun   → packageManager bun@1.1.0, engine bun >=1.1.0
```

The Node engine remains the framework engine range independently of the package manager.

## Existing-project detection

Commands that need a package manager use this precedence:

```text
package.json#packageManager
        ↓
pnpm-lock.yaml
        ↓
bun.lock / bun.lockb
        ↓
yarn.lock
        ↓
npm fallback
```

This is used by project test, dependency, and publish flows.

## Scope

Package-manager neutrality does not mean that every repository-contributor instruction inside a source checkout is itself part of the generated-project contract. The public project behavior is determined by the scaffolder, existing-project detector, and the selected manager recorded in the application manifest.
