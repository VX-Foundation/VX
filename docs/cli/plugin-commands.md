# Plugin CLI commands

VX exposes:

```text
plugins:list [root]
plugins:inspect <name> [root]
plugins:verify [root]
integrations:verify [root]
iv [root]
```

`integrations:verify` and `iv` are compatibility aliases for `plugins:verify`.

## Discovery without activation

`plugins:list` loads project configuration and discovers plugin candidates using configured integration references. It does not activate them. Output identifies origin, availability, configuration status, package version when known, and manifest state.

`plugins:inspect` looks up one discovered candidate and reports metadata. If a manifest is already available it shows manifest/API/framework/capability/permission/requirement information. Inspection does not activate the plugin host.

## Verification

`plugins:verify` loads configuration and runs integrations through the authorized plugin host. It reports active plugin security information including execution mode, source kind, capabilities, permissions, integrity state, signer, and activation order, then prints host diagnostics.

Any error diagnostic makes verification fail. The plugin host's `close` hook is run in `finally`.

See the Design Systems and project security/governance documentation for plugin permission, signature, sandbox, and organization-policy contracts.
