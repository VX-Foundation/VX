# `.vx` troubleshooting

## “Unknown block kind”

Check that the block is `#script`, `#meta`, or `#view`. `#style` and older behavior blocks are not current syntax.

## “Unknown #script statement”

`#script` is declaration-oriented. Put executable logic inside an `action`, `effect`, or supported lifecycle body rather than writing arbitrary top-level JavaScript statements.

## Import resolves outside boundary

Use a safe relative `.vx` path, a configured TypeScript alias that resolves inside the project boundary, or an installed VX package public export. Symlink/path escapes are intentionally rejected.

## Custom component fails direct `lower()`

Imported custom widgets require a resolved component-project context. Compile the module graph with `compileComponentProject()` rather than lowering an isolated AST that references unresolved components.

## `#meta` type error

Metadata expressions are checked against the corresponding SEO metadata field type when TypeScript checking is enabled. Keep `title`/`description` strings, `index` boolean, and nested Open Graph/Twitter objects structurally valid.
