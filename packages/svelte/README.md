# @vx-foundation/svelte

> **Stability: experimental.** Published for evaluation. Its API can change or be removed in any release. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

Official optional Svelte external-island integration for VX.

```bash
npm install @vx-foundation/svelte
pnpm add @vx-foundation/svelte
yarn add @vx-foundation/svelte
bun add @vx-foundation/svelte
```

Run only the command for the package manager selected by the application.

The package owns the Svelte runtime, compiler and Vite tooling used by the integration. Application authors do not manually install or assemble those encapsulated dependencies. VX remains responsible for routing, server lifecycle, External island scheduling, serialization, Forms and Render Fabric.

## Icons

`@vx-foundation/svelte/icons` renders `@vx-foundation/icons` definitions through a `use:vxIcon`
action, or as markup for `{@html}`.

```svelte
<script>
  import { faHouse } from "@vx-foundation/icons/fa";
  import { luSparkles } from "@vx-foundation/icons/lucide";
  import { renderVXIcon, vxIcon } from "@vx-foundation/svelte/icons";
</script>

<span use:vxIcon={{ icon: faHouse, size: 20, color: "#10b981" }}></span>
{@html renderVXIcon(luSparkles, { size: 20 })}
```
