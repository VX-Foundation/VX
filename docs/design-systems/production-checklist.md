# Production checklist

## Source

- Choose exactly one design-system source.
- Pin `name` and `version` intentionally.
- Use only a provider format exposed by the current framework.
- Keep local paths project-relative and plugin read scopes minimal.
- For remote data, use exact host allowlists and environment-backed credentials.

## Validation

- Validate native IR before publishing it.
- Ensure references resolve without cycles.
- Confirm theme/variant selections and token kinds.
- Validate component mappings against declared contracts.
- Review provider warnings.

## Security

- Apply source/format/identity allow/deny policy where needed.
- Require asset integrity when appropriate.
- Use a lock for reproducibility/trust requirements.
- Use signatures/trust roots when required.
- Use managed signing where local private keys must not mint production locks.
- Review organization approvals.

## Remote/offline

- Keep HTTPS endpoints stable and query-free.
- Use `frozenLockfile` for offline mode.
- Treat remote cache as cached bytes, not standalone trust evidence.

## Plugins

- Grant only `design-system-provider` unless more is required.
- Grant `read-project` only with explicit scopes.
- Prefer sandboxed execution unless trusted execution is genuinely necessary.
- Pin plugin source/integrity/signers according to project policy.

## CI

- Run `vx design:verify`.
- Run normal project checks/tests/build.
- Treat cache verification mismatch and frozen-lock drift as failures.

## Accessibility

- Declare critical text/surface pairs in `designSystemProvider.contrast` so import fails on policy regressions.
- Also run rendered accessibility/contrast tests appropriate to the product; token-pair policy cannot observe every runtime composition.
