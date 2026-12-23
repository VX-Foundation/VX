# Paths, roots, and workspace behavior

Many CLI commands accept `[root]` or `[target]`; when omitted, they default to the current working directory.

## Root commands

Examples include:

```text
dev [root]
build [root]
preview [root]
test [root]
doctor [root]
design:lock [root]
plugins:list [root]
package [root]
publish [root]
release:check [root]
```

The command resolves/forwards the root according to its implementation. Core configuration then uses that project root for `vx.config.*`, source/build directories, policies, and adapters.

## Source target commands

`check`, `format`, `lint`, and `migrate` accept either a `.vx` file or directory. They recursively skip generated/vendor directories. `inspect` and `test:component` accept one source file.

## Scaffold path rules

`vx new` requires a relative portable project path that remains inside the current working directory. It rejects traversal, absolute/UNC/drive-absolute paths, invalid control/path characters, Windows reserved device names, and non-portable trailing dot/space segments.

`vx init` works in the current directory and refuses template collisions rather than overwriting existing files.
