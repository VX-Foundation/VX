# Compiler recipes

## Parse + analyze a single native-only module

```ts
import { parse } from '@vx-foundation/language';
import { analyze } from '@vx-foundation/compiler';

const parsed = parse(source, filePath);
const result = analyze(parsed.ast, { tsCheck: true, rootDir });
const diagnostics = [...parsed.diagnostics, ...result.diagnostics];
```

## Compile an imported component graph

```ts
import { compileComponentProject } from '@vx-foundation/compiler/project';

const build = compileComponentProject('src/Card.vx', {
  rootDir: process.cwd(),
  frameworkVersion: '0.2.0'
});
```

## Build a VX component package staging directory

```ts
import { buildVXPackage } from '@vx-foundation/compiler/package';

const result = buildVXPackage('.', {
  frameworkVersion: '0.2.0'
});
```

Always inspect returned diagnostics before consuming artifacts/manifests.
