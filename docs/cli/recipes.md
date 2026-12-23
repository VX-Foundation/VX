# CLI recipes

## Create a starter application with Bun

```bash
vx new storefront --template starter --package-manager bun --yes
cd storefront
bun install
bun run verify
bun run dev
```

## Build a static target

```bash
vx build --target browser,server,static --adapter static
vx preview --host 127.0.0.1 --port 4173
```

The Configuration/Rendering manuals define which target combinations are valid.

## Check without formatting writes

```bash
vx check src
vx format src --check
vx lint src
```

## Update VX packages

```bash
vx update
```

With no package argument this updates only declared `vx` / `@vx-foundation/*` packages.

## Lock and verify a governed Design System

```bash
vx design:lock
vx design:verify
vx design:audit
```

For signed lock generation, follow the Design Systems security manual rather than copying private-key paths into general scripts.

## Package and dry-run a prerelease

```bash
vx release:check --channel next
vx package
vx publish --tag next
```

Add `--execute` to `vx publish` only in the protected publication job.
