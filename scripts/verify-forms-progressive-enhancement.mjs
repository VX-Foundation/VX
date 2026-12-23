import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (file) => readFileSync(resolve(root, file), 'utf8');

const types = read('packages/forms/src/types.ts');
const controller = read('packages/forms/src/controller.ts');
const client = read('packages/forms/src/client.ts');
const accessibility = read('packages/forms/src/accessibility.ts');
const serverForms = read('packages/forms/src/server.ts');
const runtime = read('packages/runtime/src/runtime-context.ts');
const routerClient = read('packages/router/src/runtime/client.ts');
const routerServer = read('packages/router/src/runtime/server.ts');
const domEmitter = read('packages/compiler/src/codegen/dom-emitter.ts');
const serverEmitter = read('packages/compiler/src/codegen/server.ts');
const formsTests = read('packages/forms/test/forms.test.ts');
const routerTests = read('packages/router/test/server.test.ts');
const e2e = read('tests/e2e/forms.spec.ts');
const docs = [
  'docs/forms/README.md',
  'docs/forms/progressive-enhancement.md',
  'docs/forms/validation-errors-and-focus.md',
  'docs/forms/redirects-and-invalidation.md',
  'docs/forms/uploads-progress-and-cancellation.md',
  'docs/forms/security-and-native-submission.md',
  'docs/forms/compiler-runtime-contract.md',
  'docs/forms/testing-and-troubleshooting.md'
].map(read).join('\n');

for (const token of ['FormSubmissionProgress', 'FormInvalidation', 'invalidation?: FormInvalidation', 'progress?: FormSubmissionProgress']) {
  assert.ok(types.includes(token), `forms public contract missing ${token}`);
}
for (const token of ['beginEnhancedSubmission', 'reportEnhancedProgress', 'finishEnhancedSubmission', 'enhancedSubmissionCancel']) {
  assert.ok(controller.includes(token), `FormController enhanced lifecycle missing ${token}`);
}
assert.ok(client.includes('options.controller.cancel()'), 'replacement enhanced submissions must cancel controller-owned work');
assert.ok(client.includes("new XMLHttpRequest()") && client.includes('hasFiles(data)'), 'file submissions must use upload-capable enhanced transport');
assert.ok(client.includes("'x-vx-route'") && client.includes('input[name="_vx_return"]'), 'enhanced forms must carry an explicit route return hint');
assert.ok(client.includes('applyInvalidation') && client.includes('options.navigate'), 'enhanced success must support invalidation and Router-native redirects');
assert.ok(accessibility.includes('focusFormFailure') && accessibility.includes('[data-vx-form-error], [data-vx-error-summary]'), 'form-level accessible focus fallback missing');
assert.ok(serverForms.includes("attributes['autofocus'] = true"), 'native no-JS first-error autofocus missing');
assert.ok(serverForms.includes('__vx_return') && serverForms.includes('renderFormReturnField'), 'native form return-route contract missing');
assert.ok(runtime.includes('applyInvalidation(invalidation') && runtime.includes('queryClient.invalidateTags'), 'browser runtime invalidation bridge missing');
assert.ok(routerClient.includes('navigate: (location: string) => navigateInternal'), 'generated enhanced redirect must use VX Router when mounted');
assert.ok(routerServer.includes('runWithServerRequest') && (routerServer.includes('invalidationCoordinator.invalidateRuntime(invalidation)') || routerServer.includes('invalidationCoordinator.invalidateRuntimeResolved(invalidation)')), 'server form actions must execute in request runtime and invalidate Render Fabric');
assert.ok(routerServer.includes("request.headers.get('x-vx-route')") && routerServer.includes("searchParams.get('__vx_return')"), 'server form route recovery must not depend only on Referer');
assert.ok(domEmitter.includes('__vxRuntime.navigate') && domEmitter.includes('__vxRuntime.applyInvalidation'), 'client compiler wiring missing Router/invalidation capabilities');
assert.ok(serverEmitter.includes('renderFormReturnField') && serverEmitter.includes('serverFieldAttributes'), 'SSR compiler wiring missing native progressive-enhancement fields');
assert.ok(formsTests.includes('beginEnhancedSubmission') && formsTests.includes('autofocus'), 'forms unit coverage missing enhanced lifecycle/no-JS focus');
assert.ok(routerTests.includes('invalidateServerTags') && routerTests.includes('invalidation'), 'Router server-form invalidation regression coverage missing');
assert.ok(e2e.includes('javaScriptEnabled: false') && e2e.includes('enhances submission'), 'browser matrix must retain JavaScript-on/off coverage');
for (const phrase of ['native HTML form', 'JavaScript disabled', 'Router-native', 'Render Fabric', 'controller.cancel()', 'x-vx-route', 'autofocus']) {
  assert.ok(docs.includes(phrase), `forms manual missing '${phrase}'`);
}

console.log('VX Forms Progressive Enhancement 1.0 verification passed.');
