# Organization policy reference

`organizationPolicy` connects project configuration to the signed enterprise governance layer.

```ts
organizationPolicy: {
  policyFile: '.vx/policy/organization.json',
  trustStoreFile: '.vx/policy/trust-store.json',
  required: true
}
```

## Fields

- `policyFile?: string` — signed organization policy JSON; project-relative unless external enforcement overrides it.
- `trustStoreFile?: string` — public trust-store JSON used to verify policy signatures.
- `required?: boolean` — fail configuration when no required organization policy can be loaded.

## Effective policy

During `loadConfig()`, Core:

1. validates project `designSystemSecurity` when present;
2. loads organization policy;
3. applies the organization policy as a ceiling/overlay to project plugin and Design System security policy;
4. returns the effective policy in resolved configuration.

Organization governance can therefore narrow project policy. It is not a mechanism for a project configuration to silently expand organization permissions.

The enterprise governance manual owns policy epochs, trust roots, distribution, transparency, recovery, and evidence bundles; this chapter only documents how project configuration references that layer.
