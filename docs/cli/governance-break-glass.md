# Governance break-glass commands

VX supports short-lived, scope-limited, quorum-governed emergency authorization:

```text
governance:break-glass:create
governance:break-glass:authorize <file>
governance:break-glass:verify <file>
```

Creation binds the active trust store, organization, policy/trust epochs, one or more emergency scopes, ticket, reason, TTL, replay-resistant authorization ID, signer, signing key, and output.

The command advertises these scopes:

```text
policy-distribution
transparency
release
```

Verification can require one explicit scope in addition to trust-store/quorum/region/TTL/expiry validation.

Break-glass is not a bypass around governance. It is itself a governed, signed, short-lived authorization artifact whose scope and expiry are verified.
