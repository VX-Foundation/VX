import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const root = process.cwd();
const nonce = `${Date.now()}-${Math.random()}`;
const shared = await moduleFrom('packages/shared/dist/index.js');
const runtime = await moduleFrom('packages/runtime/dist/server.js');
const forms = await moduleFrom('packages/forms/dist/server.js');
const formApi = await moduleFrom('packages/forms/dist/index.js');
const graphApi = await moduleFrom('packages/router/dist/runtime/dependency-graph.js');
const coordinatorApi = await moduleFrom('packages/router/dist/runtime/invalidation.js');
const bundler = await moduleFrom('packages/bundler/dist/service-workers.js');

// One intent id owns one semantic mutation result. Same payload replays; changed payload conflicts.
const ledger = shared.createMemoryMutationLedger({ maxEntries: 32 });
const key = shared.mutationLedgerKey({ applicationId: 'test', scope: 'session', kind: 'action', operationId: 'products:create', mutationId: 'mutation-00000001' });
const fingerprint = await shared.mutationRequestFingerprint({ method: 'POST', pathname: '/_vx/rpc/products', operationId: 'products:create', body: '{"args":["camera"]}' });
const firstClaim = await ledger.claim(key, fingerprint, 60_000);
assert.equal(firstClaim.status, 'acquired');
assert.equal((await ledger.claim(key, fingerprint, 60_000)).status, 'pending');
assert.equal((await ledger.claim(key, 'f'.repeat(64), 60_000)).status, 'conflict');
await ledger.commit(firstClaim, { status: 200, statusText: '', headers: [['content-type', 'application/json']], body: '{"ok":true}' });
assert.equal((await ledger.claim(key, fingerprint, 60_000)).status, 'committed');

// Server Action: successful mutation executes once, resolved invalidation is replayed verbatim.
let actionRuns = 0;
const actionId = `verify:orchestration:${nonce}`;
runtime.registerServerAction({ id: actionId, name: actionId, parameters: [{ name: 'name', type: 'string', optional: false }], authorization: 'public', csrf: 'disabled' }, (name) => {
  actionRuns += 1;
  runtime.invalidateServerTags(['products']);
  return { name, sequence: actionRuns };
});
const actionLedger = shared.createMemoryMutationLedger();
const actionMutationId = 'mutation-action-00000001';
const actionRequest = (name) => new Request(`https://vx.test/_vx/rpc/${encodeURIComponent(actionId)}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', [shared.VX_MUTATION_ID_HEADER]: actionMutationId },
  body: JSON.stringify({ args: [name] })
});
const dispatchOptions = {
  actionName: actionId,
  applicationId: 'verify',
  mutationScope: 'session-a',
  mutationLedger: actionLedger,
  onInvalidate: (value) => Object.freeze({ tags: Object.freeze([...new Set([...value.tags, 'route:/products'])].sort()), queries: value.queries })
};
const first = await runtime.dispatchServerAction(actionRequest('camera'), dispatchOptions);
assert.equal(first.status, 200);
assert.equal(actionRuns, 1);
const firstPayload = runtime.deserializeServerValue(await first.text());
assert.deepEqual(firstPayload.invalidation.tags, ['products', 'route:/products']);
const replay = await runtime.dispatchServerAction(actionRequest('camera'), dispatchOptions);
assert.equal(replay.status, 200);
assert.equal(replay.headers.get(shared.VX_MUTATION_REPLAYED_HEADER), '1');
assert.equal(actionRuns, 1, 'redirect/revalidation/retry must not execute an already committed action twice');
const conflict = await runtime.dispatchServerAction(actionRequest('tripod'), dispatchOptions);
assert.equal(conflict.status, 409);
assert.equal(actionRuns, 1);
assert.equal(runtime.deserializeServerValue(await conflict.text()).error.code, 'VX_MUTATION_ID_CONFLICT');

// If the handler returned (side effect may have happened) but result finalization fails, retain a receipt.
let unavailableRuns = 0;
const unavailableId = `verify:unavailable:${nonce}`;
runtime.registerServerAction({ id: unavailableId, name: unavailableId, parameters: [], returnType: 'string', authorization: 'public', csrf: 'disabled' }, () => {
  unavailableRuns += 1;
  return 123; // return validation fails after handler returned
});
const unavailableLedger = shared.createMemoryMutationLedger();
const unavailableMutationId = 'mutation-unavailable-0001';
const unavailableRequest = () => new Request(`https://vx.test/_vx/rpc/${encodeURIComponent(unavailableId)}`, {
  method: 'POST', headers: { 'content-type': 'application/json', [shared.VX_MUTATION_ID_HEADER]: unavailableMutationId }, body: JSON.stringify({ args: [] })
});
const unavailableOptions = { actionName: unavailableId, mutationLedger: unavailableLedger, mutationScope: 'session-a' };
const unavailableFirst = await runtime.dispatchServerAction(unavailableRequest(), unavailableOptions);
assert.equal(unavailableFirst.status, 500);
assert.equal(runtime.deserializeServerValue(await unavailableFirst.text()).error.code, 'VX_MUTATION_RESULT_UNAVAILABLE');
const unavailableReplay = await runtime.dispatchServerAction(unavailableRequest(), unavailableOptions);
assert.equal(unavailableReplay.status, 500);
assert.equal(unavailableReplay.headers.get(shared.VX_MUTATION_REPLAYED_HEADER), '1');
assert.equal(unavailableRuns, 1, 'post-handler finalization failure must not reopen the same mutation lease');

// Native/enhanced Forms share the same mutation identity; a failed finalizer does not rerun the action.
let formRuns = 0;
const formLedger = shared.createMemoryMutationLedger();
const formMutationId = 'mutation-form-000000001';
const formRequest = () => new Request('https://vx.test/_vx/form/product-create', {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json', origin: 'https://vx.test' },
  body: new URLSearchParams({ name: 'camera', _vx_mutation: formMutationId }).toString()
});
const formOptions = {
  schema: formApi.schema.object({ name: formApi.schema.string() }),
  operationId: 'product-create',
  mutationLedger: formLedger,
  mutationScope: 'session-a',
  authorization: 'public',
  csrf: 'disabled',
  action: ({ values }) => { formRuns += 1; return { ok: true, status: 200, data: values, invalidation: { tags: ['products'], queries: [] } }; },
  finalizeSuccess: () => { throw new Error('simulated response-finalization failure'); }
};
const formFirst = await forms.executeServerForm(formRequest(), formOptions);
assert.equal(formFirst.response.status, 500);
assert.equal(formFirst.response.headers.get('x-vx-error-code'), 'VX_MUTATION_RESULT_UNAVAILABLE');
const formReplay = await forms.executeServerForm(formRequest(), formOptions);
assert.equal(formReplay.response.status, 500);
assert.equal(formReplay.response.headers.get(shared.VX_MUTATION_REPLAYED_HEADER), '1');
assert.equal(formRuns, 1);
assert.match(forms.renderMutationField('mutation-native-0000001'), /name="_vx_mutation"/);

// Render Fabric resolves query dependencies to public cache tags before the response reaches the client.
const graph = graphApi.RenderDependencyGraph.fromManifest({
  version: 1,
  entryId: 'products-page',
  fragments: [{
    id: 'fragment:products', moduleId: 'products-page', filePath: '/products.vx', revision: 'r1',
    cache: { strategy: 'ttl', scope: 'public', freshTimeMs: 60_000, staleTimeMs: 0, staleIfErrorTimeMs: 0, tags: ['products'] },
    queryDependencies: [{ id: 'query:products:list', name: 'products', tags: [] }],
    componentDependencies: [], interactive: false
  }]
});
const nullStore = {
  invalidatePath: async () => 0, invalidateTags: async () => 0, invalidateRoute: async () => 0,
  invalidateFragment: async () => 0, delete: async () => false, clear: async () => {},
  get: async () => undefined, set: async () => {}, acquire: async () => undefined, release: async () => {}
};
const coordinator = new coordinatorApi.RenderInvalidationCoordinator({ graph, routeCache: nullStore, fragmentCache: nullStore, payloadCache: nullStore });
const resolvedInvalidation = await coordinator.invalidateRuntimeResolved({ tags: [], queries: ['products'] });
assert.deepEqual(resolvedInvalidation.invalidation.tags, ['products']);
assert.deepEqual(resolvedInvalidation.invalidation.queries, ['products']);

// PWA receives only the invalidation envelope. It marks scoped cached documents stale; it never owns mutation replay.
const out = mkdtempSync(join(tmpdir(), 'vx-render-orchestration-'));
try {
  const descriptor = {
    src: '/vx-service-worker.js', scope: '/', type: 'classic', updateViaCache: 'none', revision: `sha256:${'a'.repeat(64)}`,
    offline: { fallback: '/offline', strategy: 'network-first', networkTimeoutMs: 1000, documents: { maxEntries: 10, maxBytes: 1024 * 1024, maxDocumentBytes: 256 * 1024, maxAgeSeconds: 3600 } }
  };
  const routes = { routes: [{ id: 'offline', path: '/offline', pagePath: 'src/offline.vx', policy: { cache: { scope: 'public' } } }] };
  const built = bundler.writeServiceWorkerArtifacts(out, [descriptor], undefined, routes);
  const script = readFileSync(built.scriptPath, 'utf8');
  new vm.Script(script);
  for (const phrase of ['x-vx-render-tags', 'vxOfflineMarkStaleByTags', "data.type === 'render-invalidation'", 'invalidationId', "cached.stale ? 'stale' : 'cached'"]) {
    assert.ok(script.includes(phrase), `generated worker missing ${phrase}`);
  }
  assert.equal(built.offline.safety.mutationReplay, 'not-supported');
  assert.equal(built.offline.safety.renderInvalidation, 'tag-mark-stale');
  const registration = bundler.serviceWorkerClientRegistrationSource([descriptor]).join('\n');
  assert.ok(registration.includes(shared.VX_RENDER_INVALIDATION_EVENT));
  assert.ok(registration.includes("type: 'render-invalidation'"));
  assert.ok(registration.includes("type === 'cache-coordination-state'"));
} finally { rmSync(out, { recursive: true, force: true }); }

// Compiler/runtime ordering invariants: same idempotency key crosses Data replay -> RPC; invalidation is awaited before navigation.
const compilerActions = readFileSync(join(root, 'packages/compiler/src/codegen/dom-setup.ts'), 'utf8');
assert.ok(compilerActions.includes('mutationId: __vxAction.idempotencyKey'));
const dataOffline = readFileSync(join(root, 'packages/data/src/offline.ts'), 'utf8');
assert.ok(dataOffline.includes('idempotencyKey'));
const formClient = readFileSync(join(root, 'packages/forms/src/client.ts'), 'utf8');
assert.ok(formClient.indexOf('await options.applyInvalidation') < formClient.indexOf('await options.navigate(result.redirect)'));
const routerServer = readFileSync(join(root, 'packages/router/src/runtime/server.ts'), 'utf8');
assert.ok(routerServer.includes("headers.set('x-vx-pwa-cache', 'public')"));
assert.ok(routerServer.includes("headers.set('x-vx-render-tags', encodedTags)"));
assert.ok(routerServer.includes('normalizedTags.length <= 64'));

console.log('VX Router + Forms + Render Fabric mutation/cache orchestration verification passed.');

async function moduleFrom(relative) { return import(`${pathToFileURL(join(root, relative)).href}?orchestration=${nonce}`); }
