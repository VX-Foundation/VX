# @vx-foundation/icons

> **Stability: stable.** Part of the public API of VX. Changes follow the version rule: a breaking change is marked in the changelog and handled by `vx upgrade`. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

Industrial-grade unified icon system for the VX Framework with official support for **Font Awesome 6 Free**, **Heroicons**, and **Lucide Icons**.

## Overview

`@vx-foundation/icons` provides over **4,700+** production-ready icons:
- **Font Awesome 6 Free** (`solid`, `regular`, `brands` — 2,060 icons) via `@vx-foundation/icons/fa`
- **Heroicons** (24x24 `outline`, `solid` — 648 icons) via `@vx-foundation/icons/heroic`
- **Lucide Icons** (stroke outline — 2,029 icons) via `@vx-foundation/icons/lucide`
- Real **Webfonts** (`.woff2`, `.ttf`) & CSS under `@vx-foundation/icons/fonts` and `@vx-foundation/icons/css`
- Framework-neutral definitions: components for **Pure VX (`.vx`)** ship here, and each official integration package renders the same definitions natively.

## Installation

```bash
pnpm add @vx-foundation/icons
```

## Usage

### 1. Pure VX (`.vx`)

```vx
#script
  import { FaHouse, FaGithub } from "@vx-foundation/icons/fa"
  import { HiBars3, HiCheck } from "@vx-foundation/icons/heroic"
  import { LuSparkles, LuSearch } from "@vx-foundation/icons/lucide"
#end script

View {
  FaHouse { size: "20px", color: "#10b981" }
  FaGithub { size: "24px" }
  HiBars3 { size: "24px", strokeWidth: 1.5 }
  LuSparkles { size: "20px", color: "#6366f1" }
}
```

### 2. External framework islands

This package is framework-neutral. Official Optional Library integrations render the same icon
definitions (the lower-camel-case exports such as `faHouse`, `hiBars3`, `luSparkles`) with their
own element model through their `/icons` entry point, so the markup matches the Pure VX output.
See the README of the integration package you installed. Integrations can build on
`describeIconSvg(definition, props)` from `@vx-foundation/icons/svg`, which resolves an icon to
plain attributes and elements.

### 3. Dynamic Lookup via Native `<Icon>` Widget

```vx
#script
  import { Icon } from "@vx-foundation/widgets"
  import "@vx-foundation/icons/register"
#end script

View {
  Icon { name: "fa:house", size: "24px" }
  Icon { name: "heroic:bars-3", size: "24px" }
  Icon { name: "lucide:sparkles", size: "20px" }
}
```

## Props Contract

All icon components implement the same unified contract:

| Property | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `size` | `string \| number` | `"24px"` | Dimension applied to width and height |
| `color` | `string` | `"currentColor"` | Color applied to stroke or fill |
| `strokeWidth` | `number` | `undefined` | Custom stroke width (for line-based icons) |
| `decorative` | `boolean` | `true` | When true, renders `aria-hidden="true"` |
| `title` | `string` | `undefined` | Accessible label when `decorative: false` |
| `class` | `string` | `undefined` | Additional CSS / Visual IR class name |

## License

- Code: MIT © 2026 Veelv
- Font Awesome Free Icons & Fonts: CC BY 4.0 / SIL OFL / MIT
- Heroicons: MIT
- Lucide: ISC
