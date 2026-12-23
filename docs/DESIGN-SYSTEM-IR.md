# VX Design System IR v1

Canonical 1.0 manual: `docs/design-systems/README.md` and `/project/design-systems` in `apps/docs`.
VX 1.0 treats design systems as a versioned declarative contract before it treats them as plugins. The IR is intentionally JSON-safe and executable-code-free so a design system can be validated, diffed, audited, cached, and transported without evaluating provider JavaScript.

Official documentation: https://vx.veellv.tech/design-systems

## Contract

A Design System IR document declares:

- typed design tokens;
- semantic aliases;
- themes with bounded inheritance;
- generic variant axes such as density or brand;
- breakpoints;
- VX visual roles;
- component contracts and accessibility requirements;
- project/package asset references.

The v1 schema identifier is:

```text
https://vx.veellv.tech/schemas/design-system/v1
```

## Declarative example

```json
{
  "schema": "https://vx.veellv.tech/schemas/design-system/v1",
  "schemaVersion": 1,
  "name": "@acme/design",
  "version": "1.0.0",
  "tokens": {
    "color.brand": { "kind": "color", "value": "#2563eb" },
    "color.action": { "ref": "color.brand" },
    "space.md": { "kind": "dimension", "value": "1rem" }
  },
  "themes": {
    "dark": {
      "tokens": {
        "color.brand": "#60a5fa"
      }
    }
  },
  "variants": {
    "density": {
      "default": "comfortable",
      "options": {
        "comfortable": { "tokens": { "space.md": "1rem" } },
        "compact": { "tokens": { "space.md": "0.75rem" } }
      }
    }
  }
}
```

Themes and variants may override existing token contracts but cannot create hidden token surfaces. A token kind cannot silently change between themes or variant options.

## Security rules

Design System IR v1 is data, not an execution surface.

The strict JSON boundary also enforces a maximum of **128 nested object/array containers** before native JSON parsing. Excessive nesting is rejected as `VX_DESIGN_JSON_DEPTH_EXCEEDED`, so a small hostile document cannot force recursive scanner stack exhaustion. Duplicate object keys remain invalid.

- Functions, class instances, exotic prototypes, accessor properties, unknown fields, and duplicate JSON object keys are rejected.
- `__proto__`, `prototype`, and `constructor` are rejected as object keys.
- Token strings cannot contain CSS structural delimiters that could escape a generated custom-property declaration.
- References are explicit `{ "ref": "token.name" }` values; implicit string interpolation is not used by the IR.
- Missing references, alias cycles, and theme inheritance cycles are rejected.
- Resource counts and string sizes are bounded.
- Asset sources are project/package relative only. URLs, schemes, absolute paths, traversal, encoded traversal, backslashes, query strings, and fragments are rejected.
- Asset `integrity` is active SRI (`sha256`/`sha384`/`sha512`) enforcement: when present, VX hashes the exact referenced bytes before accepting the design system. Enterprise `strict`/`locked-down` policy requires SRI for every declared asset.
- Remote credential/network acquisition is separate from the IR. Phase 3 providers may translate external payloads only after data has crossed a permissioned acquisition boundary.
- Untrusted/provider-produced text should cross the `parseDesignSystemJson()` boundary before becoming IR; the parser rejects duplicate keys before object validation.

## Component contracts

A design system can describe how a component satisfies a VX widget contract without executing that component:

```json
{
  "widget": "Button",
  "props": {
    "disabled": { "type": "boolean" }
  },
  "events": {
    "click": { "payload": "none" }
  },
  "accessibility": {
    "accessibleName": "required",
    "focus": "self",
    "keyboard": ["enter", "space"]
  }
}
```

Every `widget` value is checked against the canonical `@vx-foundation/widgets` registry, so a design system cannot create a second hidden primitive namespace.

`validateDesignComponentCompatibility()` prevents an implementation contract from weakening required props, events, slots, parts, keyboard behavior, accessibility roles, or accessible-name requirements.

## Compiler projection

`toVisualDesignSystem()` converts the validated IR into the existing compiler-facing `VisualDesignSystem` contract. This keeps one visual compiler pipeline instead of introducing a parallel styling engine.

```ts
import { defineDesignSystemIR, toVisualDesignSystem } from '@vx-foundation/design-system';

const system = defineDesignSystemIR(document);
const visual = toVisualDesignSystem(system, {
  variants: { density: 'compact' }
});
```

The current projection maps named themes into compiler visual modes and resolves breakpoints/token references deterministically.

The projection also preserves every resolved `DesignTokenKind` in `VisualDesignSystem.tokenKinds`. The compiler checks `theme.<token>` references against the destination visual property's token-kind contract before CSS emission, records the accepted kind on `VisualResolvedProperty`, and rejects manually authored `var(--vx-...)` references that would bypass this analysis. Generic `string` tokens are not accepted by resource-capable properties; future asset/resource references require an explicit typed contract. Token and alias names must also have a unique compiler custom-property projection; names such as `color.brand` and `color-brand` cannot coexist because both would otherwise become `--vx-color-brand`.

## CLI

The CLI accepts declarative JSON only for these commands:

```bash
vx design:validate design-system.json
vx design:inspect design-system.json
vx design:diff previous.json next.json
```

These commands do not import or execute JavaScript/TypeScript design-system files. Input is size-checked before reading, must be a regular `.json` file, and is parsed with duplicate-key rejection.

## Provider boundary

Phase 3 adds deterministic provider adapters around this IR. DTCG, Tokens Studio, Figma Variables payloads, and canonical VX-IR files are translated into the same validated contract. Remote credentials and network acquisition remain outside the parser boundary: third-party acquisition must still pass through the Plugin Security Foundation and Kernel, then publish validated data rather than compiler internals.
