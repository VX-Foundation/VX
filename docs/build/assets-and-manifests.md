# Assets and build manifests

After the browser target completes, VX runs its own asset pipeline. It processes the emitted browser tree, copies governed `public/` files, copies verified Design System assets, generates requested responsive variants, and writes public manifests.

Key files include:

```text
vx.assets.json
vx.hints.json
vx.icons.json
```

The browser build also temporarily uses Vite's private:

```text
.vx/manifest.json
```

VX consumes and removes that private manifest before public asset discovery.

## Critical asset graph

The private Vite manifest is traversed from the single browser entry through static imports. Entry JS, imported CSS, assets, and static dependencies become the `criticalAssets` input used by the resource-hint pipeline.

For hashing, SRI, responsive images, favicon validation, `public/` modes, and asset security, use the Assets & `public/` manual.
