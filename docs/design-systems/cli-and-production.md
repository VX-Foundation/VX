# CLI and production workflow

## Validate VX IR

```bash
vx design:validate <file>
```

## Inspect VX IR

```bash
vx design:inspect <file>
```

## Diff VX IR

```bash
vx design:diff <previous> <next>
```

These three commands operate on declarative VX Design System IR files.

## Lock

```bash
vx design:lock [root]
```

Options:

```text
--out <file>
--signing-key <file>
--signer <identity>
```

Lock creation bypasses persistent provider/plugin cache as a trust-mint barrier.

## Verify

```bash
vx design:verify [root]
```

Verifies the active configured design-system source against lock, provenance, signature, and policy.

## Audit

```bash
vx design:audit [root]
```

Reports provider/source trust state and warnings.

## Production/CI

For governed projects, verify the design system before the normal framework check/test/build pipeline. Treat cache verification mismatch and frozen-lock drift as release failures.
