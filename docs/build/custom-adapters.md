# Custom deployment adapters

An adapter can be selected by name or configured with options. The lower-level build path recognizes an executable custom module through:

```ts
adapter: {
  name: 'company-platform',
  options: {
    module: './build/company-adapter.mjs'
  }
}
```

The loaded module must export either:

```ts
export default function deploy(context) { ... }
```

or an object with:

```ts
export default { deploy(context) { ... } }
```

## Deployment result contract

The adapter returns:

```ts
{
  name: string,
  primaryEntry?: string,
  files: string[]
}
```

VX verifies that every returned file exists under `outDir` and is not a symbolic link. `primaryEntry` must also remain inside `outDir`.

## Security boundary

The adapter module itself is executable build-time JavaScript. The current low-level `adapter.options.module` loader resolves a relative module against the project root but does not sandbox the module. Do not treat a custom adapter specifier as untrusted data. Govern the source just like any build plugin or release tool.
