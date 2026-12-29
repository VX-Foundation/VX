# Complete VX CLI command reference

The current command registry contains **72 commands**. This page is derived from the command registrations in `packages/core/src/cli/cli.ts`; the verifier checks that signatures and registered options remain represented.

Global CAC help/version support is enabled with `--help` and `--version`.

## Project creation

### `vx new <name>`

Create a new VX project or library.

Options:

- `-t, --template <template>` — Template: basic, starter, fullstack, library.
- `-pm, --package-manager <pm>` — Package manager: npm, pnpm, yarn, bun.
- `--external-framework <integration>` — External framework: pure-vx, react, vue, svelte.
- `-y, --yes` — Use non-interactive defaults.
- `--overwrite` — Overwrite target directory if not empty.
- `--library` — Create a convention-based VX library.

### `vx create <name>`

Alias for vx new.

Options:

- `-t, --template <template>` — Template: basic, starter, fullstack, library.
- `-pm, --package-manager <pm>` — Package manager: npm, pnpm, yarn, bun.
- `--external-framework <integration>` — External framework: pure-vx, react, vue, svelte.
- `-y, --yes` — Use non-interactive defaults.
- `--overwrite` — Overwrite target directory if not empty.
- `--library` — Create a convention-based VX library.

### `vx init`

Initialize VX in the current directory.

Options:

- `-t, --template <template>` — Choose a template. Default: `basic`.
- `-pm, --package-manager <pm>` — Package manager: npm, pnpm, yarn, bun.
- `--external-framework <integration>` — External framework: pure-vx, react, vue, svelte.
- `--library` — Initialize a convention-based VX library.

## Development and build

### `vx dev [root]`

Start the development server.

No command-specific options are registered.

### `vx build [root]`

Build one or more deployment targets.

Options:

- `--mode <mode>` — development or production. Default: `production`.
- `--target <targets>` — browser,server,edge,static,library.
- `--adapter <adapter>` — Official or custom deployment adapter.
- `--sourcemap <policy>` — none, linked, hidden, inline.
- `--no-incremental` — Disable incremental build cache.
- `--no-analysis` — Disable bundle analysis.

### `vx preview [root]`

Preview an existing production build locally.

Options:

- `--host <host>` — Host interface. Default: `127.0.0.1`.
- `--port <port>` — TCP port. Default: `4173`.

## Tooling and tests

### `vx test [root]`

Run official VX tests.

Options:

- `--filter <pattern>` — Filter tests.
- `--kind <kinds>` — unit,component,dom,ssr,hydration,route,action,endpoint,browser,visual,accessibility,performance,security,fuzz.
- `--watch` — Keep the test runner active.
- `--coverage` — Collect coverage when supported by the configured runner.
- `--update-snapshots` — Update visual and text snapshots.
- `--all` — Run every configured test layer.

### `vx check [target]`

Run compiler-backed project checks.

No command-specific options are registered.

### `vx format [target]`

Format VX files with the canonical printer.

Options:

- `--check` — Check without writing.

### `vx lint [target]`

Run VX diagnostics and formatting policy.

Options:

- `--fix` — Apply safe formatting fixes.

### `vx inspect <file>`

Inspect compiler graphs, boundaries, and generated output.

Options:

- `--generated` — Include generated client and server output.

### `vx migrate [target]`

Migrate deterministic legacy VX syntax and external-framework integrations.

Options:

- `--write` — Write safe migrations.
- `--external-framework <integration>` — Detect legacy .tsx/.jsx/.vue/.svelte usage and add only the matching official VX integration.

### `vx doctor [root]`

Diagnose the VX toolchain and workspace.

No command-specific options are registered.

## Dependencies

### `vx add <package>`

Add a registry package and synchronize vx.lock.

Options:

- `-D, --dev` — Use devDependencies.
- `--peer` — Use peerDependencies.
- `--optional` — Use optionalDependencies.
- `--no-install` — Only update metadata.

### `vx remove <package>`

Remove a package and synchronize vx.lock.

Options:

- `-D, --dev` — Use devDependencies.
- `--peer` — Use peerDependencies.
- `--optional` — Use optionalDependencies.
- `--no-install` — Only update metadata.

### `vx update [package]`

Update one package or all VX packages.

Options:

- `-D, --dev` — Use devDependencies.
- `--peer` — Use peerDependencies.
- `--optional` — Use optionalDependencies.
- `--no-install` — Only update metadata.

### `vx upgrade [root]`

Take the project to a newer VX release. Without `--write` it prints the plan and changes nothing: the two releases, each VX package whose version changes, the packages removed from or added to `package.json`, the breaking changes between the two releases, and what has to be done by hand. See [Upgrading a project](../migrations/upgrading.md).

Options:

- `--write` — Change `package.json`, install, migrate the sources and run the doctor.
- `--tag <tag>` — Distribution tag or exact version to go to. The default is `latest`.
- `--no-install` — With `--write`: change `package.json` and stop before the installation.

## Design Systems

### `vx design:validate <file>`

Validate a declarative VX Design System IR document.

No command-specific options are registered.

### `vx design:inspect <file>`

Inspect a declarative VX Design System IR document.

No command-specific options are registered.

### `vx design:diff <previous> <next>`

Compare two VX Design System IR documents.

No command-specific options are registered.

### `vx design:lock [root]`

Create an exact VX Design System supply-chain lockfile.

Options:

- `--out <file>` — Project-relative lockfile path.
- `--signing-key <file>` — Ed25519 private key used to sign the design-system attestation.
- `--signer <identity>` — Stable signer identity recorded in the attestation.

### `vx design:verify [root]`

Verify the active VX Design System source, lockfile, provenance, and signature policy.

No command-specific options are registered.

### `vx design:audit [root]`

Audit the active VX Design System provider, lock, provenance, policy, and warnings.

No command-specific options are registered.

## Enterprise governance

### `vx governance:audit [root]`

Audit the active signed organization policy without activating plugins.

No command-specific options are registered.

### `vx governance:verify [root]`

Run the organization-governed CI verification gate.

Options:

- `--evidence-out <file>` — Write a tamper-evident CI/release evidence bundle.
- `--checkpoint <file>` — Bind and verify the Phase 8 state/history transparency checkpoint.
- `--log-checkpoint <file>` — Bind a witness-federated append-only transparency-log checkpoint.
- `--inclusion-proof <file>` — Bind proof that the active policy bundle is included in the transparency log.
- `--break-glass <file>` — Bind an explicitly verified emergency authorization into evidence.

### `vx governance:sync [root]`

Synchronize centrally distributed organization policy and commit anti-rollback state.

Options:

- `--url <url>` — HTTPS organization policy distribution endpoint.
- `--bootstrap-trust-store <file>` — Externally pinned bootstrap trust store.
- `--distribution-file <file>` — External cache for the verified distribution chain.
- `--state-file <file>` — External anti-rollback governance state.
- `--history-file <file>` — External tamper-evident governance history JSONL.
- `--token-env <name>` — Environment variable containing a bearer token for the central endpoint.
- `--allow-private-network` — Explicitly allow a central authority on a private network.

### `vx governance:sign <file>`

Sign a VX organization policy with Ed25519.

Options:

- `--signing-key <file>` — Ed25519 private key used only for signing.
- `--signer <identity>` — Stable organization signer identity.
- `--out <file>` — Output path; defaults to replacing the input file.

### `vx governance:bundle:sign <file>`

Sign an epoch-bound VX enterprise policy bundle.

Options:

- `--signing-key <file>` — Ed25519 private key of the currently trusted authority root.
- `--signer <identity>` — Stable authority signer identity.
- `--out <file>` — Output path; defaults to replacing the input file.

### `vx governance:bundle:authorize <file>`

Add an independent authority signature to an enterprise policy bundle.

Options:

- `--signing-key <file>` — Ed25519 private key of another trusted authority.
- `--signer <identity>` — Stable authority signer identity.
- `--out <file>` — Output path; defaults to replacing the input file.

### `vx governance:checkpoint:create [root]`

Create and sign a transparency checkpoint from the accepted external governance state.

Options:

- `--signing-key <file>` — Ed25519 private key of a transparency witness.
- `--signer <identity>` — Stable transparency witness identity.
- `--out <file>` — Checkpoint output file.

### `vx governance:checkpoint:authorize <file>`

Add another transparency witness signature.

Options:

- `--signing-key <file>` — Ed25519 private key of another transparency witness.
- `--signer <identity>` — Stable transparency witness identity.
- `--out <file>` — Output path; defaults to replacing the input file.

### `vx governance:checkpoint:verify <file>`

Verify transparency witness quorum and checkpoint integrity.

Options:

- `--trust-store <file>` — Active enterprise trust store containing transparency witnesses.

### `vx governance:root-ceremony:create <candidateTrustStore>`

Create the first signature for an offline trust-root rotation ceremony.

Options:

- `--organization <name>` — Organization bound to the rotation.
- `--policy-epoch <epoch>` — Policy epoch that will carry the trust rotation.
- `--from-trust-epoch <epoch>` — Previously accepted trust epoch.
- `--to-trust-epoch <epoch>` — Candidate trust epoch; must be previous + 1.
- `--ceremony-id <id>` — Unique offline ceremony identifier.
- `--signing-key <file>` — Offline Ed25519 root-ceremony private key.
- `--signer <identity>` — Root-ceremony signer identity.
- `--out <file>` — Ceremony output file.

### `vx governance:root-ceremony:authorize <file>`

Add another offline root-ceremony signature.

Options:

- `--signing-key <file>` — Offline Ed25519 root-ceremony private key.
- `--signer <identity>` — Root-ceremony signer identity.
- `--out <file>` — Output path; defaults to replacing the ceremony.

### `vx governance:root-ceremony:verify <file>`

Verify offline root-ceremony quorum/federation and candidate fingerprint.

Options:

- `--trust-store <file>` — Previous trust store containing offline ceremony roots.
- `--candidate-trust-store <file>` — Optional candidate trust store to compare against the ceremony fingerprint.

### `vx governance:recovery:create <candidateTrustStore>`

Create the first signature for an independently governed disaster-recovery ceremony.

Options:

- `--previous-bundle <file>` — Last known-good accepted policy bundle.
- `--last-checkpoint <file>` — Optional last known-good signed transparency-log checkpoint.
- `--organization <name>` — Organization.
- `--policy-epoch <epoch>` — Recovering policy epoch.
- `--from-trust-epoch <epoch>` — Current trust epoch.
- `--to-trust-epoch <epoch>` — Candidate trust epoch.
- `--recovery-id <id>` — Unique recovery ceremony identifier.
- `--reason <reason>` — authority-loss, authority-compromise, regional-disaster, or control-plane-loss.
- `--ticket <ticket>` — Incident/change ticket.
- `--signing-key <file>` — Recovery-custody Ed25519 private key.
- `--signer <identity>` — Recovery authority identity.
- `--out <file>` — Recovery ceremony output.

### `vx governance:recovery:authorize <file>`

Add another independent disaster-recovery signature.

Options:

- `--signing-key <file>` — Recovery-custody Ed25519 private key.
- `--signer <identity>` — Recovery authority identity.
- `--out <file>` — Output path; defaults to replacing the ceremony.

### `vx governance:recovery:verify <file>`

Verify recovery quorum/federation and last-known-good anchors.

Options:

- `--trust-store <file>` — Previous trust store containing recovery authority.
- `--candidate-trust-store <file>` — Candidate trust store to fingerprint.
- `--previous-bundle <file>` — Last known-good accepted policy bundle.
- `--last-checkpoint <file>` — Optional last known-good transparency checkpoint.

### `vx governance:transparency-replica:receipt <checkpoint>`

Create a signed receipt from one transparency-service replica.

Options:

- `--signing-key <file>` — Replica Ed25519 private key.
- `--replica <identity>` — Replica identity.
- `--out <file>` — Receipt output file.

### `vx governance:transparency-replica:verify <checkpoint>`

Verify replicated transparency-service quorum/federation.

Options:

- `--trust-store <file>` — Active trust store containing transparencyService replicas.
- `--receipts <files>` — Comma-separated replica receipt files.
- `--minimum-tree-size <size>` — Optional freshness floor.

### `vx governance:transparency-equivocation:prove <left> <right>`

Create a cryptographic proof that a witness signed conflicting roots.

Options:

- `--trust-store <file>` — Active trust store containing transparency witnesses.
- `--out <file>` — Equivocation proof output.

### `vx governance:transparency-equivocation:verify <file>`

Verify a witness-equivocation proof.

Options:

- `--trust-store <file>` — Active trust store containing transparency witnesses.

### `vx governance:transparency-progression:verify <first> <second> <consistency>`

Verify append-only progression between two signed checkpoints.

Options:

- `--trust-store <file>` — Active trust store containing transparency witnesses.

### `vx governance:transparency-gossip:verify <left> <right>`

Verify signed replica gossip and reject split-view observations.

Options:

- `--trust-store <file>` — Active trust store containing witnesses and transparency replicas.
- `--consistency <file>` — Required consistency proof when the two gossip checkpoints have different tree sizes.

### `vx governance:recovery-state:create <ceremony>`

Initialize the persistent disaster-recovery state machine from a verified ceremony.

Options:

- `--trust-store <file>` — Trust store containing recovery authority.
- `--out <file>` — Recovery state file; must not already exist.

### `vx governance:recovery-state:transition <file>`

Advance the recovery state machine using atomic compare-and-swap persistence.

Options:

- `--status <status>` — applying, committed, or aborted.
- `--bundle-hash <digest>` — Required recovered bundle digest when committing.
- `--checkpoint-digest <digest>` — Optional transparency checkpoint digest bound to recovery.
- `--reason <text>` — Operational reason for the transition.
- `--out <file>` — Optional output file; default updates the state atomically in place.

### `vx governance:recovery-state:verify <file>`

Verify recovery state integrity and binding to its authorized recovery ceremony.

Options:

- `--ceremony <file>` — Authorized recovery ceremony.
- `--trust-store <file>` — Trust store containing recovery authority.

### `vx governance:ops:audit:verify <file>`

Verify a tamper-evident operational audit JSONL trail and surface security alerts.

Options:

- `--include-warnings` — Include warning-level records in alert output.

### `vx governance:break-glass:create`

Create a short-lived, scoped, quorum-governed emergency authorization.

Options:

- `--trust-store <file>` — Active trust store containing emergency authority and TTL policy.
- `--organization <name>` — Organization.
- `--policy-epoch <epoch>` — Active policy epoch.
- `--trust-epoch <epoch>` — Active trust epoch.
- `--scope <scopes>` — Comma-separated scopes: policy-distribution,transparency,release.
- `--ticket <id>` — Incident/change ticket.
- `--reason <text>` — Emergency reason.
- `--ttl-seconds <seconds>` — Short authorization lifetime bounded by trust policy.
- `--authorization-id <id>` — Unique replay-resistant authorization identifier.
- `--signing-key <file>` — Emergency-authority Ed25519 private key.
- `--signer <identity>` — Emergency signer identity.
- `--out <file>` — Authorization output file.

### `vx governance:break-glass:authorize <file>`

Add another independent emergency-authority signature.

Options:

- `--signing-key <file>` — Emergency-authority Ed25519 private key.
- `--signer <identity>` — Emergency signer identity.
- `--out <file>` — Output path; defaults to replacing the authorization.

### `vx governance:break-glass:verify <file>`

Verify emergency quorum, region federation, scope, TTL, and expiry.

Options:

- `--trust-store <file>` — Active enterprise trust store.
- `--scope <scope>` — Require one explicit emergency scope.

### `vx governance:transparency-log:append`

Append a verified governance artifact digest to the organization transparency log.

Options:

- `--log-file <file>` — Transparency JSONL log.
- `--organization <name>` — Organization.
- `--kind <kind>` — policy-bundle, governance-evidence, release-attestation, root-ceremony, recovery-ceremony, or break-glass.
- `--artifact <file>` — Governance artifact whose semantic digest is published.
- `--bootstrap-trust-store <file>` — Bootstrap trust required when publishing distributed governance evidence.

### `vx governance:transparency-log:checkpoint`

Create the first witness signature over the current append-only Merkle root.

Options:

- `--log-file <file>` — Transparency JSONL log.
- `--signing-key <file>` — Transparency witness Ed25519 private key.
- `--signer <identity>` — Witness identity.
- `--out <file>` — Signed Merkle checkpoint.

### `vx governance:transparency-log:authorize <file>`

Add another witness signature to a Merkle checkpoint.

Options:

- `--signing-key <file>` — Transparency witness Ed25519 private key.
- `--signer <identity>` — Witness identity.
- `--out <file>` — Output path; defaults to replacing the checkpoint.

### `vx governance:transparency-log:verify <file>`

Verify witness quorum/federation and optionally compare a checkpoint to a log.

Options:

- `--trust-store <file>` — Active trust store containing transparency witnesses.
- `--log-file <file>` — Optional transparency JSONL log to recompute.

### `vx governance:transparency-log:inclusion`

Create a Merkle inclusion proof for one transparency-log entry.

Options:

- `--log-file <file>` — Transparency JSONL log.
- `--index <index>` — Zero-based leaf index.
- `--tree-size <size>` — Optional historical tree size; defaults to the full log.
- `--out <file>` — Proof output file.

### `vx governance:transparency-log:inclusion:verify <file>`

Verify a Merkle inclusion proof and optionally anchor it to a signed checkpoint.

Options:

- `--checkpoint <file>` — Signed Merkle checkpoint.
- `--trust-store <file>` — Trust store required when a checkpoint is supplied.

### `vx governance:transparency-log:consistency`

Create an RFC6962-style consistency proof between two tree sizes.

Options:

- `--log-file <file>` — Transparency JSONL log.
- `--first-size <size>` — Older tree size.
- `--second-size <size>` — Newer tree size; defaults to the full log.
- `--out <file>` — Proof output file.

### `vx governance:transparency-log:consistency:verify <file>`

Verify append-only consistency and optionally anchor both roots to signed checkpoints.

Options:

- `--first-checkpoint <file>` — Older signed Merkle checkpoint.
- `--second-checkpoint <file>` — Newer signed Merkle checkpoint.
- `--trust-store <file>` — Trust store required when signed checkpoints are supplied.

### `vx governance:release:attest`

Create a governed release attestation binding evidence, SBOM, provenance, and release subjects.

Options:

- `--evidence <file>` — Verified governance evidence bundle.
- `--bootstrap-trust-store <file>` — Required bootstrap trust store used to verify distributed evidence.
- `--checkpoint <file>` — Optional external transparency checkpoint.
- `--sbom <file>` — SPDX or CycloneDX SBOM file.
- `--sbom-format <format>` — spdx-json or cyclonedx-json.
- `--provenance <file>` — Release provenance document.
- `--subject <entries>` — Comma-separated name=path release subjects.
- `--signing-key <file>` — Ed25519 private key of a release attestor.
- `--signer <identity>` — Stable release attestor identity.
- `--out <file>` — Release attestation output file.

### `vx governance:release:authorize <file>`

Add another release-attestor signature.

Options:

- `--signing-key <file>` — Ed25519 private key of another release attestor.
- `--signer <identity>` — Stable release attestor identity.
- `--out <file>` — Output path; defaults to replacing the input file.

### `vx governance:release:verify <file>`

Verify release-attestor quorum and bound governance evidence/checkpoint.

Options:

- `--trust-store <file>` — Active enterprise trust store containing release attestors.
- `--evidence <file>` — Governance evidence bundle referenced by the attestation.
- `--bootstrap-trust-store <file>` — Required bootstrap trust store used to verify distributed evidence.
- `--checkpoint <file>` — Transparency checkpoint referenced by the attestation.

### `vx governance:evidence:verify <file>`

Verify a VX governance CI/release evidence bundle.

Options:

- `--bootstrap-trust-store <file>` — Verify the embedded distribution chain from this bootstrap trust store.

## Plugins and integrations

### `vx plugins:list [root]`

Discover VX plugin candidates without executing them.

No command-specific options are registered.

### `vx plugins:inspect <name> [root]`

Inspect discovered plugin metadata without activation.

No command-specific options are registered.

### `vx plugins:verify [root]`

Resolve, authorize, and verify configured VX plugins.

No command-specific options are registered.

### `vx integrations:verify [root]`

Compatibility alias for plugins:verify.

No command-specific options are registered.

### `vx iv [root]`

Alias for plugins:verify.

No command-specific options are registered.

## Package and release

### `vx package [root]`

Validate and stage a VX library for publication.

Options:

- `-o, --out <directory>` — Override staging directory.

### `vx publish [root]`

Stage, verify provenance, and publish a VX package.

Options:

- `--tag <tag>` — latest, next, or canary. Default: `latest`.
- `--access <access>` — public or restricted. Default: `public`.
- `--execute` — Perform publication; default is registry dry-run.
- `--otp <otp>` — Registry one-time password.
- `--signing-key <file>` — Ed25519 private key used to sign release provenance.
- `--signer <identity>` — Stable signer identity recorded in vx.signature.json.

### `vx release:check [root]`

Validate release policy and API compatibility.

Options:

- `--channel <channel>` — canary, next, stable. Default: `next`.
- `--baseline <file>` — Override API baseline.
- `--json` — Print JSON.

### `vx release:snapshot [root]`

Write the public API compatibility baseline.

Options:

- `--out <file>` — Override snapshot path.

## Tooling and tests

### `vx test:component <file>`

Compile one component through the production harness.

No command-specific options are registered.

## Reference boundaries

- Options inherited through the dependency-command helper are listed for `add`, `remove`, and `update` because they are part of the actual public command surface.
- This page records parser surface. Topic chapters document whether a registered flag has a current implementation limitation.
- Arguments/options consumed deeper in configuration files or package scripts are not invented here as CLI flags.
