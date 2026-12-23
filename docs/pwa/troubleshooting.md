# Troubleshooting

VX PWA diagnostics are fail-closed and are intended to explain why a build, registration, cache write, update, background operation or deployment was refused. Do not suppress a diagnostic by weakening the surrounding security policy; resolve the cause or explicitly change the owning capability configuration.

## Installation and package activation

| Diagnostic | Meaning | Recovery |
| --- | --- | --- |
| `VX_PWA_PRECACHE_REQUIRES_SERVICE_WORKER` | Precache was enabled while Service Worker ownership is disabled. | Enable the worker or set `precache: false`. |
| `VX_PWA_RUNTIME_CACHE_REQUIRES_SERVICE_WORKER` | Runtime cache was enabled without a Service Worker. | Enable the worker or disable runtime caching. |
| `VX_PWA_OFFLINE_REQUIRES_SERVICE_WORKER` | Offline navigation requires the framework worker. | Enable the worker or remove offline configuration. |
| `VX_PWA_UPDATES_REQUIRES_SERVICE_WORKER` | Update lifecycle cannot exist without a worker. | Enable the worker or set `updates: false`. |
| `VX_PWA_BACKGROUND_REQUIRES_SERVICE_WORKER` | A background capability was configured without the worker. | Enable the worker or disable the capability. |
| `VX_PWA_BACKGROUND_FALLBACK_REQUIRED` | Background capability configuration omitted the mandatory fallback. | Set `fallback: 'foreground'`. |

## Manifest, routes and assets

| Diagnostic | Meaning | Recovery |
| --- | --- | --- |
| `VX_PWA_ICON_NOT_SQUARE` | A PWA icon candidate is not square. | Provide a square PNG/SVG source with truthful dimensions. |
| `VX_PWA_PRECACHE_ASSET_NOT_FOUND` | A configured additional precache asset is absent from the final Asset Graph. | Fix the asset path or remove it from `additionalAssets`. |
| `VX_PWA_OFFLINE_ROUTE_GRAPH_REQUIRED` | Offline validation did not receive the final Router graph. | Build through the normal VX bundler pipeline. |
| `VX_PWA_OFFLINE_FALLBACK_ROUTE_NOT_FOUND` | The configured fallback is not an exact public page route. | Add the route or point `offline.fallback` at an existing route. |
| `VX_PWA_OFFLINE_FALLBACK_PRIVATE_ROUTE_DENIED` | A private/partitioned route was selected as offline fallback. | Use a public fallback route. |

## Cache and persisted-data security

| Diagnostic | Meaning | Recovery |
| --- | --- | --- |
| `VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED` | An authenticated/credentialed response did not satisfy the explicit public-cache contract. | Do not cache the response, or make the backend response intentionally public where that is safe. |
| `VX_PWA_SET_COOKIE_CACHE_DENIED` | An observable `Set-Cookie` response reached a managed public cache path. | Keep the response out of the public PWA cache. |
| `VX_PWA_VARY_CACHE_DENIED` | The response varies on a header other than `Accept-Encoding`. | Bypass managed caching or change the response contract. |
| `VX_PWA_CACHE_KEY_DENIED` | The URL cannot be normalized into the safe managed cache key model. | Use an exact same-origin GET path without unsupported query/credential components. |
| `VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED` | Cached bytes or security-registry metadata failed SHA-256/schema validation. | Let VX purge the affected managed entry and recover from the network/build artifacts. |

## Service Worker and updates

| Diagnostic | Meaning | Recovery |
| --- | --- | --- |
| `VX_PWA_SERVICE_WORKER_CODE_INTEGRITY_FAILED` | The public worker bytes do not match the emitted SHA-256 fingerprint. | Fix CDN/proxy output and redeploy the exact build. |
| `VX_PWA_SERVICE_WORKER_OWNERSHIP_MISMATCH` | The registration scope/script does not match the VX-owned descriptor. | Remove the conflicting registration or deploy under the configured scope. |
| `VX_PWA_UPDATE_CACHE_POLICY_DENIED` | Worker update caching was configured more permissively than P10 allows. | Use `updateViaCache: 'none'`. |
| `VX_PWA_UPDATE_ARTIFACT_INVALID` | The update descriptor does not match the expected schema/revision contract. | Rebuild and deploy a consistent artifact set. |

## Production deployment

| Diagnostic | Meaning | Recovery |
| --- | --- | --- |
| `VX_PWA_DEPLOYMENT_SERVICE_WORKER_CACHE_INVALID` | The deployed worker is missing the required `Cache-Control: no-cache`. | Fix adapter/CDN headers and redeploy. |
| `VX_PWA_DEPLOYMENT_CUSTOM_CACHE_CONTROL_CONFLICT` | Custom platform headers overlap a protected PWA Cache-Control rule. | Remove the conflicting rule and let the VX adapter own protected paths. |
| `VX_PWA_DEPLOYMENT_MANIFEST_INVALID` | `vx.pwa-deployment.json` is not canonically consistent with the build. | Rebuild; do not hand-edit framework-owned deployment metadata. |

## Mutation/replay protection

`VX_MUTATION_ID_CONFLICT` means one mutation identity was reused with different semantic input. `VX_MUTATION_IN_PROGRESS` means another execution currently owns that identity. `VX_MUTATION_RESULT_UNAVAILABLE` means the business handler returned but VX could not safely finalize its normal response; the identity stays closed to automatic replay. Reconcile authoritative application state before creating a new non-idempotent intent.

The PWA Service Worker still declares `mutationReplay: not-supported`; Runtime/Data owns the business replay queue and preserves the same idempotency key.

## Installability and permissions

`pwa.unsupported` means VX has no usable programmatic installation prompt in the current context. It does not mean the browser can never offer manual installation. A `NotAllowedError` from `pwa.install()` is surfaced as a failed result; VX does not retry the prompt automatically.

Notifications permission is application-explicit-only. Push is application-server-owned and there is no `sendPush()` API in VX.

## Browser E2E and Stable

Run:

```bash
pnpm verify:pwa
pnpm test:pwa:browser
pnpm verify:pwa:stable
```

The browser matrix must pass in Chromium, Firefox and WebKit. Native browser/OS installation, standalone launch, uninstall/reinstall and installed-app update remain separate device-lab evidence in `release/evidence/pwa-native-installation.json`. A pending device-lab record must continue to block a Stable declaration.

## DevTools

Use the PWA panel's **Why cached?** view to inspect the real cache strategy, revision, timestamp, source route/asset and Render Fabric tags for managed resources. PWA DevTools is read-only: opening it must not create caches, request permissions, register background tasks, activate updates or execute mutations.

## P15 release-contract diagnostics

| Diagnostic | Meaning | Recovery |
| --- | --- | --- |
| `VX_PWA_RELEASE_CONTRACT_INCOMPLETE` | A governed phase omitted one of the required evidence classes or release scripts. | Complete the phase evidence in `quality/pwa-phase-delivery-contract.json` and rerun `pnpm verify:pwa:release-contract`. |
| `VX_PWA_DOCS_STRUCTURE_DRIFT` | `docs/pwa/` no longer contains exactly the canonical P15 manual structure. | Restore the 18 canonical documents or intentionally version the delivery contract before changing the information architecture. |
| `VX_PWA_APPS_DOCS_DRIFT` | A canonical PWA chapter is missing from the generated `/pwa` portal. | Run the docs generator, commit the generated route, and rerun the gate. |
| `VX_PWA_EXAMPLE_EVIDENCE_MISSING` | A governed phase's example evidence is missing or no longer demonstrates the required public contract. | Restore/update the example together with the implementation and documentation. |
