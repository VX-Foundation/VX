# @vx-foundation/react

> **Stability: experimental.** Published for evaluation. Its API can change or be removed in any release. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

Official optional React integration for VX external islands.

Install only the VX integration package in a VX application:

```bash
npm install @vx-foundation/react
pnpm add @vx-foundation/react
yarn add @vx-foundation/react
bun add @vx-foundation/react
```

Run only the command for the package manager selected by the application.

The package owns its React runtime, JSX/TSX compiler support, server helper, source-map/HMR adapter logic, and Vite React toolchain dependencies. VX Router, Forms, Render Fabric, server lifecycle, and application routing remain VX-owned.

The package implements all seven neutral adapter capabilities: `compile`, `transform`, `ssr`, `hydration`, `hmr`, `source-map`, and `diagnostics`. Since Phase 18, compiler/bundler/runtime/server/core contain no concrete React ownership; all React-specific compilation and runtime behavior remains here.

Public entries:

- `@vx-foundation/react` — integration identity and public React island helpers;
- `@vx-foundation/react/adapter` — VX `ExternalFrameworkAdapter` descriptor;
- `@vx-foundation/react/client` — browser mount/hydration bridge;
- `@vx-foundation/react/server` — React server rendering helper owned by the integration;
- `@vx-foundation/react/vite` — native React Vite toolchain factory consumed by the VX bundler;
- `@vx-foundation/react/testing` — dependency-free runtime bridge factory for contract tests.

## Icons

`@vx-foundation/react/icons` renders `@vx-foundation/icons` definitions as real React `<svg>` elements.

```tsx
import { faHouse } from "@vx-foundation/icons/fa";
import { luSparkles } from "@vx-foundation/icons/lucide";
import { VXIcon, createReactIcon } from "@vx-foundation/react/icons";

const Sparkles = createReactIcon(luSparkles);

export function Navbar() {
  return (
    <nav>
      <VXIcon icon={faHouse} size={20} color="#10b981" />
      <Sparkles size={20} />
    </nav>
  );
}
```
