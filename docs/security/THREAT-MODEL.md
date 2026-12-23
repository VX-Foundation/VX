# VX threat model

## Assets

VX protects source code, package metadata, lockfiles, signing keys, plugin code, build outputs, server credentials, user sessions, request data, serialized state, generated HTML, caches, source maps, and release provenance.

## Trust boundaries

- application source to parser and compiler;
- compiler output to browser runtime;
- request bytes to server body parsing and routing;
- server state to serialization and hydration;
- project filesystem to plugins and tooling;
- registry packages to package installation and build;
- CI workers to release signing and publication;
- browser extensions and third-party scripts to hydration recovery.

## Adversaries

The model includes malicious request senders, compromised dependencies, malicious or compromised plugins, poisoned caches, hostile project files, compromised CI credentials, malicious browser extensions, accidental secret publication, and maintainers making unsafe configuration changes.

## Required controls

Inputs are bounded before deep processing. Parsers return diagnostics instead of process crashes. Serialization rejects executable or prototype-mutating structures. HTTP bodies enforce byte, field, depth, and node limits. Executable plugins run in separate child-process sandboxes with mediated I/O, ESM-only module loading, explicit per-plugin grants, bounded IPC/operations, source identity, and optional detached signatures. The Node Permission Model is defense-in-depth rather than the sole security boundary. Install lifecycle scripts are denied by default. Releases require clean provenance and verified publication manifests. Security tests cover every unsafe exception.

## Out of scope

The framework cannot protect applications that deliberately expose secrets to client code, disable authorization, run arbitrary untrusted native code, or deploy on a compromised host. VX must diagnose unsafe configuration but cannot make those environments trustworthy.

## Plugin sandbox adversarial boundary

Plugin code is assumed malicious. VX sandbox internals are a separate trust domain; plugin-visible module roots must never include sandbox bootstrap/runtime files. Source approval is not sufficient by itself: every importable plugin/dependency module is content-pinned and rechecked at load time. Mediated IPC requires an active host call and is budgeted. Persistent cache corruption and deterministic divergence are fail-closed.
