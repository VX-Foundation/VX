# Troubleshooting

## `VX_DESIGN_SYSTEM_SOURCE_CONFLICT`

Keep exactly one active source: inline `designSystem`, one `designSystemProvider`, or one plugin publication.

## `VX_DESIGN_REMOTE_POLICY_REQUIRED`

A remote provider needs `designSystemSecurity.remote`.

## `VX_DESIGN_REMOTE_DISABLED`

Set `designSystemSecurity.remote.enabled: true`.

## `VX_DESIGN_REMOTE_HOST_DENIED`

The exact host is not allowed or is explicitly denied.

## `VX_DESIGN_REMOTE_PRIVATE_NETWORK_DENIED`

DNS resolved to a private/loopback/link-local/reserved address without explicit private-network opt-in.

## `VX_DESIGN_REMOTE_OFFLINE_REQUIRES_FROZEN_LOCK`

Set `frozenLockfile: true` for offline remote acquisition.

## `VX_DESIGN_IMPORT_CACHE_MISMATCH`

Verify mode found different fresh semantics than the cached provider result. Investigate rather than silently overwriting.

## `VX_DESIGN_LOCK_MISSING`

Policy or remote acquisition requires a lock entry for the active identity.

## `VX_DESIGN_LOCK_MISMATCH`

Source/provider identity, source integrity, version, or semantic revision drifted from the exact lock.

## Figma multiple collections

Set `collection` to a unique ID or exact name.

## Figma BOOLEAN rejected

IR v1 has no boolean token kind.

## Tokens Studio mixed format rejected

Use one legacy or DTCG representation; `auto` intentionally refuses mixed shape.

## Style Dictionary provider rejected

Use `format: 'style-dictionary'` for declarative Style Dictionary token JSON. VX intentionally rejects JavaScript config/hooks; pre-transform those outside VX or use a governed plugin.

## Contrast policy does not run

Contrast validation is opt-in. Add `designSystemProvider.contrast` entries naming resolved foreground/background color tokens.

## Whole app reload after token change

Current Core dev integration invalidates the complete module graph. Semantic diffs exist, but selective dependency invalidation is not wired yet.
