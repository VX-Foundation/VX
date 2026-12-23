# Errors, exit codes, and diagnostics

VX commands generally throw when a blocking condition is detected. The top-level CLI prints synchronous parse/action errors and sets exit code 1; command/runtime promise failures also represent failed command execution.

## Compiler diagnostics

Commands such as `check`, `lint`, `format`, `inspect`, `package`, and `test:component` expose diagnostic codes from their underlying compiler/tooling/package implementation rather than translating every condition into generic CLI text.

## Non-error informational outcomes

Examples include:

```text
No dependency changes were required.
No Design System IR changes detected.
No VX plugin candidates were discovered.
Skipping unconfigured VX test layer '...'.
```

Those messages are not equivalent to a command failure unless the handler later throws.

## Stable automation

For CI, prefer exit status plus machine-readable output where explicitly offered. `release:check --json` is a current example of structured output. Most other commands currently use human-readable stdout/stderr rather than a universal `--json` flag.

Do not parse terminal color/text as a long-term machine API unless the specific command documents a stable structured output contract.
