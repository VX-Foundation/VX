# Remote sources and reproducible acquisition

Remote acquisition is deny-by-default and requires `designSystemSecurity.remote`.

## Generic HTTPS source

```ts
designSystemProvider: {
  format: 'dtcg',
  remote: {
    kind: 'https',
    url: 'https://design.example.com/tokens.json'
  },
  name: '@acme/design',
  version: '1.0.0'
},

designSystemSecurity: {
  remote: {
    enabled: true,
    allowedHosts: ['design.example.com']
  }
}
```

## Security boundary

The implementation enforces/validates HTTPS, default port 443, no embedded credentials, no fragment, no query parameters, exact host allowlist, optional denylist, DNS resolution before request, private/reserved network blocking by default, TLS >=1.2, denied redirects, response limits, and timeout.

`allowPrivateNetwork: true` is an explicit opt-in.

## Credentials

Generic HTTPS supports environment-backed bearer or custom-header credentials.

## Raw-response cache

Remote acquisition maintains a separate cache under:

```text
.vx/cache/design-systems/remote/
```

It is distinct from the semantic import cache.

## Offline mode

```ts
designSystemSecurity: {
  frozenLockfile: true,
  remote: {
    enabled: true,
    allowedHosts: ['design.example.com'],
    offline: true
  }
}
```

Offline remote acquisition requires `frozenLockfile: true`, otherwise Core throws `VX_DESIGN_REMOTE_OFFLINE_REQUIRES_FROZEN_LOCK`.

A remote cache without a matching lock is not sufficient trust evidence.

## Remote lock requirement

Core verifies remote semantics under a policy that requires a lock entry, binding allowed acquisition to exact source/semantic identity.
