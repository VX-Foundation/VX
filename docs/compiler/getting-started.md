# Getting started with the compiler

Application projects normally invoke the compiler through the VX bundler/CLI. The public package is also available for tooling and framework-level use.

```ts
import { parse } from '@vx-foundation/language';
import { analyze, lower } from '@vx-foundation/compiler';

const parsed = parse(source, '/project/Card.vx');
const analyzed = analyze(parsed.ast);

if (![...parsed.diagnostics, ...analyzed.diagnostics].some(d => d.severity === 'error')) {
  const output = lower(parsed.ast, analyzed.graph, analyzed.visual, analyzed.data);
  console.log(output.clientCode, output.serverCode);
}
```

That isolated form works for native-only source. A module using imported custom components needs project resolution and should be compiled with `compileComponentProject()` so imports, contracts, dependency order, revisions, and codegen context are available.

```ts
import { compileComponentProject } from '@vx-foundation/compiler/project';
```

The compiler does not execute the emitted application. Client/server runtimes are separate packages documented under `/runtime` and `/server`.
