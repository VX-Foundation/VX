# @vx-foundation/vue

> **Stability: experimental.** Published for evaluation. Its API can change or be removed in any release. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

Official optional Vue integration for VX external islands.

Install only the VX integration package in a VX application:

```bash
npm install @vx-foundation/vue
pnpm add @vx-foundation/vue
yarn add @vx-foundation/vue
bun add @vx-foundation/vue
```

Run only the command for the package manager selected by the application.

The package owns the Vue runtime, SFC compiler support, server renderer bridge, source-map/HMR adapter logic, and native Vite Vue toolchain dependency. VX Router, Forms, Render Fabric, server lifecycle, and application routing remain VX-owned.

The package implements all seven neutral adapter capabilities: `compile`, `transform`, `ssr`, `hydration`, `hmr`, `source-map`, and `diagnostics`. Since Phase 18, compiler/bundler/runtime/server/core contain no concrete Vue ownership; all Vue-specific SFC compilation and runtime behavior remains here.

Public entries:

- `@vx-foundation/vue` — integration identity and public Vue island helpers;
- `@vx-foundation/vue/adapter` — VX `ExternalFrameworkAdapter` descriptor;
- `@vx-foundation/vue/client` — browser mount/hydration bridge;
- `@vx-foundation/vue/server` — Vue server rendering helper owned by the integration;
- `@vx-foundation/vue/vite` — native Vue Vite toolchain factory consumed by the VX bundler;
- `@vx-foundation/vue/testing` — dependency-injected runtime bridge for contract tests.

## Icons

`@vx-foundation/vue/icons` renders `@vx-foundation/icons` definitions as real Vue `<svg>` vnodes.

```vue
<script setup>
import { faHouse } from "@vx-foundation/icons/fa";
import { luSparkles } from "@vx-foundation/icons/lucide";
import { VXIcon, createVueIcon } from "@vx-foundation/vue/icons";

const Sparkles = createVueIcon(luSparkles);
</script>

<template>
  <VXIcon :icon="faHouse" :size="20" color="#10b981" />
  <Sparkles :size="20" />
</template>
```
