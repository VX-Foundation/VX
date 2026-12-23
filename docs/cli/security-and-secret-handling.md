# CLI security and secret handling

The CLI performs several security-sensitive operations. Treat command arguments, environment variables, filesystem paths, and generated artifacts according to their trust boundary.

## Signing keys

Design-system and package/governance signing commands accept private-key file paths. Implementations generally require regular files, reject symbolic links in security-sensitive key paths where implemented, and enforce size bounds such as the 64 KiB package/design-system signing-key limit.

Do not commit private keys to a project simply because a command accepts a path.

## Remote authority tokens

`governance:sync --token-env <name>` accepts the **name** of an environment variable that contains the bearer token. This avoids requiring the secret value itself as a normal CLI argument.

## Package registry OTP

`vx publish --otp` accepts a 6-to-8 digit registry one-time password. CLI arguments can be observable through local process tooling on some systems; prefer the registry/package-manager's supported secure mechanisms when organizational policy requires stronger secret handling.

## Project creation paths

Scaffolding rejects absolute/traversal/non-portable project paths and builds through a staging directory.

## Declarative Design System file commands

`design:validate`, `design:inspect`, and `design:diff` accept declarative `.json` regular files with a 2 MiB limit rather than executing arbitrary configuration code.
