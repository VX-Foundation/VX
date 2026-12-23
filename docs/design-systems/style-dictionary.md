# Style Dictionary interoperability

VX provides a native, declarative `style-dictionary` import format for **Style Dictionary token data**.

```ts
export default defineConfig({
  designSystemProvider: {
    format: 'style-dictionary',
    path: './design/tokens.json',
    name: 'acme-design',
    version: '1.0.0'
  }
})
```

The provider accepts traditional nested token objects with `value`, optional `type`, `description`/`comment`, inherited group `type`, and `{token.path}` references. Common Style Dictionary type names such as `spacing`, `sizing`, `borderRadius`, `fontSizes`, `boxShadow`, and their VX/DTCG equivalents are normalized into Design System IR.

Type-less primitive source tokens are also supported. VX infers safe primitive kinds during IR resolution; composite token values require an explicit supported type.

## Zero-trust boundary

`format: 'style-dictionary'` is a **data importer**, not a JavaScript execution bridge. VX does not execute Style Dictionary configuration files, custom transforms, formatters, actions, parsers, modules, or arbitrary hooks. This preserves the same deterministic provider and supply-chain boundary used by DTCG, Tokens Studio, Figma Variables, and VX IR.

If a project needs custom Style Dictionary transforms, execute them outside the VX provider boundary and give VX the resulting JSON, or implement a governed VX plugin with explicit capabilities and permissions.

## References and provenance

A source value such as:

```json
{
  "color": {
    "brand": { "type": "color", "value": "#2563eb" },
    "action": { "type": "color", "value": "{color.brand}" }
  }
}
```

becomes a real IR reference from `color.action` to `color.brand`, so reference cycles, missing targets, kind compatibility, deterministic revision hashing, cache verification, lockfile verification, and source provenance continue through the standard VX pipeline.
