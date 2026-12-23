# Server build

The server target creates an SSR bundle under:

```text
dist/server/
```

The configuration uses:

```text
ssr               true
ssr.noExternal    true
target            node20
format            es
production minify esbuild
```

Two entries are generated:

```text
vx-server.mjs  ← virtual:vx-server-app
server.mjs     ← virtual:vx-node-app
```

Additional server chunks use:

```text
chunks/[name]-[hash].mjs
```

`vx-server.mjs` exposes the generated Router server application surface used by SSR and static generation. `server.mjs` is the standalone Node launcher consumed by the Node deployment adapter.

`noExternal: true` means the server build asks Vite to bundle dependencies instead of relying on arbitrary runtime package resolution. Deployment adapters can then reason about a concrete output tree.
