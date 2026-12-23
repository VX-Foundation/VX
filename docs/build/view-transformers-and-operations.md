# View transformers and build operations

The bundler supports ordered `viewTransformers` identifiers that can transform compiler-emitted component code for the `client` or `server` target.

An identifier is:

```text
module
module#namedExport
```

with `default` used when no export name is provided.

A transformer receives:

```ts
{
  code,
  id,
  filePath,
  target: 'client' | 'server'
}
```

and can return source code, `{ code }`, or `undefined`.

## Safety checks

Operation identifiers reject absolute paths, URL/data/node/file protocols, path traversal, backslashes/control characters, invalid export identifiers, missing modules, symlink modules, and non-file modules. Project-relative operations must begin with `./` and remain inside the real project root.

## Determinism warning

A transformer is executable build logic. Its output participates in final artifacts but VX cannot make an arbitrary transform deterministic if it reads time/network/random state internally. Use governed, deterministic transforms for reproducible releases.
