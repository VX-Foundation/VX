# Favicon customization

All configured paths are relative to `build.assets.publicDir`.

## One explicit primary

```ts
export default defineConfig({
  favicon: 'brand/mark.svg'
});
```

## Primary, fallback, and touch icon

```ts
export default defineConfig({
  favicon: {
    source: 'brand/mark.svg',
    fallback: 'brand/legacy.ico',
    appleTouchIcon: 'brand/touch.png'
  }
});
```

When an explicit primary is configured and fallback is not `false`, VX auto-uses `favicon.ico` if that conventional fallback exists, unless another fallback path was supplied.

## Disable fallback

```ts
favicon: {
  source: 'favicon.svg',
  fallback: false
}
```

## Disable Apple touch icon

```ts
favicon: {
  source: 'favicon.svg',
  appleTouchIcon: false
}
```

## Disable automatic favicon output

```ts
favicon: false
```

Configured paths cannot be absolute URLs, absolute filesystem paths, contain unsafe path segments, or escape the public directory.
