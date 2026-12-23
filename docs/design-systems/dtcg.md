# W3C Design Tokens / DTCG provider

VX exposes a native `dtcg` provider for the DTCG-shaped token surface implemented by the current IR.

```ts
designSystemProvider: {
  format: 'dtcg',
  path: 'design/tokens.json',
  name: '@acme/design',
  version: '1.0.0'
}
```

## Group type inheritance

A group `$type` is inherited by nested tokens unless a nested token provides its own `$type`.

## Supported DTCG types

```text
color       -> color
dimension   -> dimension
fontFamily  -> font-family
fontWeight  -> font-weight
duration    -> duration
cubicBezier -> easing
number      -> number
string      -> string
```

This is the exact current mapping in the provider.

Do not interpret `format: 'dtcg'` as a claim that every possible DTCG type or future feature is implemented.

## Value normalization

Colors, dimensions, durations, cubic bezier, font families, font weights, numbers, and strings are normalized according to provider rules. Unsupported representations fail.

## References

`{token.path}` becomes an explicit IR reference and is later resolved by the common resolver.
