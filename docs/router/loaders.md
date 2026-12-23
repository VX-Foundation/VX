# Route loaders

Loaders are JavaScript/TypeScript utility modules that export `load(context)`.

Directory loaders use `loader.ts`, `loader.js`, or `loader.mjs` and are inherited. Page-specific loaders use `page.loader.*`, `index.loader.*`, or `<flat-name>.loader.*`.

```ts
export async function load({ params, search, parentData, signal }) {
  return { product: await readProduct(params.id, signal) };
}
```

Loader context contains `location`, typed `params`, decoded `search`, `parentData`, `signal`, and—when available—`request`, `locals`, and `runtime`.

Loaders execute in inheritance order. Each loader must return an object or `undefined`. A child loader may not redefine a data key returned by a parent loader. Navigation cancellation propagates through the `AbortSignal`.
