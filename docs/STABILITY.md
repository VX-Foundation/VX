# Stability

What a project can count on when it uses VX, in one page. The other policy documents describe how the project is run; this one says what the promise is.

## What the version number promises

Every `@vx-foundation/*` package is released together and has the same version.

**Today, VX 0.x.** The framework is not at 1.0, and the number says so:

| Release | Example | What it may do |
| --- | --- | --- |
| Patch | 0.4.0 to 0.4.1 | Fix defects. It never asks a project to change its code or its `package.json`. |
| Minor | 0.4.x to 0.5.0 | Add features, and break something when that is needed. |

**From VX 1.0.**

| Release | Example | What it may do |
| --- | --- | --- |
| Patch | 1.2.0 to 1.2.1 | Fix defects. |
| Minor | 1.2.x to 1.3.0 | Add features. It never breaks. |
| Major | 1.x to 2.0.0 | Break something. |

## How a breaking change reaches you

A breaking change is never silent, in 0.x or later:

1. It is an entry of `CHANGELOG.md` that starts with **Breaking:** and says what to do.
2. `vx upgrade` prints the breaking changes between the release a project has and the one it goes to, before it changes anything.
3. What can be changed safely by a program, `vx upgrade --write` changes: `package.json`, and the sources through `vx migrate`. What cannot is listed for the owner of the project.

The list `vx upgrade` shows is copied from those changelog entries, and `pnpm version:check` fails when the two differ. A change to an exported declaration of a stable package is caught by the public API baseline described in [Compatibility policy](COMPATIBILITY.md).

## How something is retired

From VX 1.0, a part of the public API is not removed at once:

1. A minor release marks it as deprecated: `@deprecated` in its declaration, a warning where the framework can give one, and the replacement in the changelog.
2. It keeps working until the next major release, and for at least one minor release after the mark.
3. The next major release may remove it, as a breaking change.

In 0.x a minor release may remove something without that wait. The three steps of the section above still apply.

## Three kinds of package

Each package has one tier. It is in the `vx.stability` field of its `package.json`, in the first lines of its README, and in `release/package-tiers.json`. `vx doctor` tells a project when it depends directly on a package that is not stable.

| Tier | What it means | Packages |
| --- | --- | --- |
| **Stable** | The public API of VX. Everything on this page applies. | `core`, `server`, `create-vx`, `router`, `runtime`, `widgets`, `forms`, `icons` |
| **Internal** | Comes with `@vx-foundation/core`. A project does not import it; it can change in any release, a patch included. | `compiler`, `bundler`, `language`, `interop`, `types`, `tooling`, `package-system`, `plugins`, `design-system` |
| **Experimental** | Published for evaluation. Its API can change or be removed in any release, and a defect in it does not hold a release back. | `data`, `cache`, `pwa`, `react`, `vue`, `svelte`, `devtools`, `testing`, and the tooling listed in [Package tiers](PACKAGE-TIERS.md) |

## What counts as public API

For a stable package:

- what its `exports` field names, with the types those entries declare;
- the `vx` commands and their options;
- the `.vx` language of the frozen specification, and the fields of `vx.config.ts`;
- documented diagnostics codes.

Not public, in any package: a file path that `exports` does not name, the layout of `dist`, generated code, the text of a message, virtual module names, and anything the documentation does not describe.

A diagnostic may become stricter in a minor release when that closes a security, correctness or accessibility defect; the changelog then says how to adapt.

## Support

See [Support policy](SUPPORT-POLICY.md) for which releases receive fixes and which Node.js versions and browsers are supported.

## Related

- [Compatibility policy](COMPATIBILITY.md): how the public API is recorded and compared between releases.
- [Package tiers](PACKAGE-TIERS.md): the rules for placing and moving a package.
- [Stabilization process](STABILIZATION.md): canary, next and stable releases.
- [Versioning](VERSIONING.md): the current release line and distribution tags.
- [Upgrading a project](migrations/upgrading.md): `vx upgrade`.
