# Upgrading a project

`vx upgrade` takes a project from the VX release it has to a newer one. Every `@vx-foundation/*` package is released together under one version, so the command moves all of them at once.

## See the plan

```bash
vx upgrade
```

Nothing is changed. The command asks the registry of the project which release `latest` names and prints:

- the release the project has and the release it would go to;
- each VX package whose version changes;
- packages removed from `package.json` and packages added to it, with the reason;
- the breaking changes of every release between the two, one line each;
- what has to be done by hand afterwards.

```text
VX 0.2.0 -> 0.4.0

Versions
  @vx-foundation/core  ^0.2.0 -> ^0.4.0

Removed from package.json
  @vx-foundation/cli: merged into @vx-foundation/core, which provides the vx command

Added to package.json
  @vx-foundation/icons: icons are an optional package and a view of this project shows icons by name

Breaking changes between the two releases
  [0.4.0] Icons are an optional package. ...
```

Without `--tag` the command goes to the newest release. Use `--tag next` for the pre-release channel, or `--tag 0.4.0` for an exact version. The command refuses to go to a release older than the one the project has.

## Apply it

```bash
vx upgrade --write
```

1. `package.json` is rewritten: versions, removed packages, added packages. Its indentation is kept.
2. The package manager of the project installs. If the installation fails, `package.json` is put back exactly as it was.
3. The release that was just installed migrates the sources (`vx migrate --write`). A source it cannot change safely is listed and left untouched.
4. The doctor of the new release checks the project (`vx doctor`).

The command ends with `The project is at VX <version>.` or with the list of what is still to do. Commit the project before running it, so the change is one diff to review.

`--no-install` with `--write` changes `package.json` and stops, for a project whose installation runs elsewhere.

## A project on 0.1 to 0.3

Those releases do not have the command. Run it once from the new release:

```bash
npx -p @vx-foundation/core@latest vx upgrade
npx -p @vx-foundation/core@latest vx upgrade --write
```

When the project crosses 0.4.0 the plan also:

- removes `@vx-foundation/cli`: the `vx` command is part of `@vx-foundation/core`;
- removes `@vx-foundation/tooling`, `router`, `runtime`, `forms` and `widgets` when the code of the project does not import them, because the core brings them; one the code imports stays and is updated;
- removes `@vx-foundation/seo`, `dev-server` and `shared`, which no longer exist, and lists the import to change when the code uses one;
- adds `@vx-foundation/icons` when a view gives a widget an icon by name (`iconLeft`, `iconRight`, `dataIcon`);
- lists each file that imports `packageLibrary` from `@vx-foundation/core`, which now comes from `@vx-foundation/core/package`.

## What it does not do

- It does not touch a range such as `workspace:*` or `file:`; those are listed as left alone.
- It does not update packages outside `@vx-foundation`. Use the package manager for those.
- It reads the breaking changes from the registry, so it needs the network for the plan. Only the public name `@vx-foundation/core` is sent. A private registry and its credentials are read from the `.npmrc` of the project, through `npm view`.
- With pnpm 11, an installation stops until the project states in `pnpm-workspace.yaml` whether `esbuild` may run its install script. A project created by 0.4.0 or later has the answer; an older one needs the two lines described in [CLI troubleshooting](../cli/troubleshooting.md). Until then the command reports the failed installation and restores `package.json`.

`vx update` remains the command that only changes versions.
