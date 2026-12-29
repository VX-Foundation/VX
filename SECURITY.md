# VX Security Policy

## Supported releases

Security fixes are provided for the newest VX 0.x release, the one a plain install gets from the `latest` tag. Earlier 0.x releases are superseded by it: a fix is published as a new release, not backported. Release candidates under `next` and canary builds are evaluation artifacts and carry no support guarantee. From VX 1.0 on, fixes cover the latest minor release and the one before it, as [`docs/SUPPORT-POLICY.md`](docs/SUPPORT-POLICY.md) states.

## Reporting a vulnerability

Do not open a public issue containing exploit details. Use GitHub Private Vulnerability Reporting at https://github.com/VX-Foundation/vx/security/advisories/new. Include the affected package and version, a minimal reproduction, expected impact, and any known mitigation. The canonical repository and private reporting destination are configured; stable publication still requires independent audit evidence and all readiness gates.

## Security invariants

VX treats source files, route inputs, serialized state, server-action bodies, package archives, and generated HTML as untrusted. The default platform:

- escapes text and serialized state;
- rejects executable URL schemes;
- requires explicit action authorization and CSRF policy;
- limits action payload size, nesting, node count, and parameter count;
- isolates request state and disposes it deterministically;
- emits restrictive security headers and per-request CSP nonces;
- forbids package install lifecycle scripts;
- requires provenance, publication-manifest verification, and compatibility checks for stable releases;
- isolates sandboxed plugins in separate child processes with bounded resources, restricted module loading, and mediated I/O;
- binds signed plugin identities to executable source integrity through detached `vx.plugin.json` manifests;
- blocks plugin reads of environment files, credentials, private keys, VCS internals, and dependency trees.
- keeps remote design-system acquisition disabled by default and requires exact HTTPS host allowlists before network access;
- denies private/non-public, IPv4-mapped/compatible IPv6, NAT64, Teredo, 6to4 and other transition destinations by default, pins the vetted DNS result into the TLS connection, and never follows redirects;
- keeps remote design-system credentials environment-backed and excludes credential values from request fingerprints, cache records, lock provenance, and audit output;
- requires remote design-system bytes to pass bounded JSON acquisition, source integrity, lockfile/provenance, provider translation, and Design System IR validation before compiler use;
- caps strict design-system JSON nesting at 128 container levels before native JSON parsing and rejects duplicate object keys;
- reads design-system sources/locks/caches through verified file descriptors and commits security-sensitive lock/cache files through exclusive temporary files plus atomic rename instead of pathname re-open/truncate flows;
- requires provider-backed managed signing for design-system trust establishment whenever project/organization policy requests it and unconditionally under `strict`/`locked-down`; managed providers never receive VX-managed private-key bytes, and returned Ed25519 signatures are verified locally;
- preserves Design System IR token kinds through compiler projection and rejects property/token-kind mismatches, resource-capable use of generic string tokens, and direct `var(--vx-...)` references that would bypass typed token analysis;
- serializes design-system hot-reload commits, discards stale asynchronous generations, and reads watched sources through verified no-follow file descriptors so a pathname race cannot publish stale or substituted content;
- treats deterministic plugin cache as an optimization only: design-system trust minting bypasses persistent plugin cache entirely, while verification recomputes fresh values and fails closed on cache divergence without mutating cache state;
- enforces declared Design System asset SRI against exact project/package bytes and requires every asset to be pinned when effective policy sets `requireAssetIntegrity` (forced by `strict`/`locked-down`);
- forbids raw `url(...)` resource fetches from Design System roles; resource-capable visual properties use integrity-pinned `asset.<name>` references that are content-addressed and reverified again when served or materialized by the asset pipeline;

Unsafe exceptions must be explicit, narrowly scoped, documented, and covered by a security test.

## Coordinated disclosure timeline

The security team acknowledges a complete report within three business days, provides an initial severity assessment within seven business days, and targets a fix or mitigation plan within ninety days. Critical active exploitation is handled on an emergency timeline. Dates may change when coordination with other vendors is required, but reporters receive status updates.

## Advisories and external audits

Confirmed issues follow the private advisory process in `docs/security/ADVISORIES.md`. External audits follow `docs/security/EXTERNAL-AUDIT.md`; an audit is not described as complete until its scope, date, auditor identity, unresolved findings, and remediation status are published.

## Organization governance boundary

VX treats enterprise organization policy as a security boundary above project configuration. `strict` and `locked-down` policies are accepted only when the signed policy and its public trust store are supplied by external environment/CI authority. A policy and trust store committed together inside an application repository are not considered enterprise trust, because a repository author could replace both.

Organization policy is monotonic: project configuration may narrow permissions further, but cannot re-enable denied plugin identities/capabilities, trusted execution, private-network acquisition, unsigned artifacts, or unapproved Design System/plugin revisions. Policy signatures prove policy authorship; separate explicit approval records authorize exact artifacts. External trust stores also pin separate plugin and Design System artifact public keys, so a repository cannot reuse an organization-approved signer name with a replacement project-controlled key. In strict profiles, missing centrally pinned artifact trust roots fail closed rather than falling back to project keys. Strict/locked-down authority files must also be supplied through absolute external paths that resolve outside the project root; setting an environment variable to a repository-local policy does not promote it to enterprise authority.

Phase 10 keeps disaster recovery as a separate cryptographic domain. Recovery keys cannot alias policy-authority key material. A valid recovery ceremony is bound to the last known good bundle/checkpoint, exact candidate trust-store fingerprint, and a one-step trust-epoch transition; it authorizes the transition but does not waive the candidate authority quorum. Remote, HSM, and KMS signing responses are verified locally against configured Ed25519 public keys and exact request payloads. Replicated transparency receipts and witness checkpoints provide independent evidence for append-only progression and equivocation detection.

Phase 11 keeps managed key services outside the VX trust boundary: adapters receive no private-key bytes or provider credentials, and every Ed25519 response is locally verified against the pinned public key and requested key identity. Transparency HTTP writes require explicit authorization and atomic append semantics; signed gossip rejects split views and requires consistency proofs for tree growth. Recovery state persistence uses monotonic transitions plus compare-and-swap so stale workers fail closed.
