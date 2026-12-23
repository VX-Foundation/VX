# Build architecture

VX separates semantic compilation from general-purpose bundling.

```text
.vx files
   │
   ▼
VX Compiler / Router
   │
   ├─ client component code
   ├─ server component code
   ├─ Visual CSS
   ├─ route records
   └─ dynamic module loaders
          │
          ▼
vitePluginVX (pre plugin)
          │
          ▼
Vite / Rollup
   ├─ browser graph
   ├─ server graph
   ├─ edge graph
   └─ library graph
          │
          ▼
VX post-build gates
   ├─ route/capability manifests
   ├─ browser graph extraction
   ├─ security checks
   ├─ assets + icons
   ├─ deployment adapter
   ├─ bundle analysis
   └─ reproducibility metadata
```

## Ownership boundaries

The **compiler** owns VX language semantics, component contracts, Visual generation, and client/server component code. The **Router** owns the application graph, dynamic loaders, route metadata, and runtime route modules. The **Vite plugin** bridges those artifacts into Vite. **Vite/Rollup** owns ESM graph bundling, minification, content-hashed JS/CSS filenames, source maps, and chunk generation. The **VX bundler orchestrator** owns target selection, policies, deterministic post-processing, manifests, asset pipeline, security checks, and deployment adapters.

This boundary is why `.vx` files are never treated as arbitrary JavaScript loaders and why application policy can be validated before output mutation.

## Browser graph extraction

The browser build asks Vite for a private manifest at:

```text
client/.vx/manifest.json
```

VX parses that manifest, recursively follows the static import graph from the single browser entry, derives the critical asset set, then removes the private `.vx` manifest directory before public asset discovery. `vx.assets.json` and `vx.hints.json` are the public VX manifests.
