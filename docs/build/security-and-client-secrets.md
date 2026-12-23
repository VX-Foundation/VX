# Build security and client secret checks

VX applies several security boundaries during build.

## Client `process.env` leak scan

After the browser build, VX reads emitted JavaScript and fails if a chunk contains a runtime `process.env.` reference. The lexical scan ignores occurrences inside string literals, template literals, and comments, so documentation text and generated messages do not create false positives.

This is a defensive release gate intended to catch Node environment access leaking into client output.

It is not a universal secret scanner. A hard-coded secret or a different accidental exposure pattern will not necessarily contain that token. Secret governance must still happen at configuration/plugin/server boundaries.

## Path validation

Before destructive output mutation, build options reject unsafe project-relative paths and invalid enums/numbers. Static stylesheet files must be regular non-symlink files inside the project root.

## Deterministic walker

Source fingerprinting refuses symbolic links instead of following them, preventing a symlink from silently extending the hashed source boundary outside the project.

## Executable extensions

Custom adapters and view transformers execute JavaScript at build time. Treat them as trusted build extensions subject to plugin/organization policy where applicable.
