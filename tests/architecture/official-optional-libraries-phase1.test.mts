import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION,
  ExternalFrameworkAdapterError,
  assertExternalAdapterCapability,
  createExternalAdapterRequestContext,
  defineExternalFrameworkAdapter,
  invokeExternalAdapterCapability,
  validateExternalFrameworkAdapter
} from '../../packages/interop/src/adapter.ts';

const root = resolve(import.meta.dirname, '..', '..');

function validAdapter() {
  return {
    abiVersion: EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION,
    id: '@example/neutral-adapter',
    version: '1.2.3',
    extensions: ['.widget'],
    capabilities: ['compile', 'hydration', 'diagnostics'],
    hooks: {
      compile: ({ source }: { source: string }) => ({ code: source, loader: 'js' as const }),
      hydration: () => ({ runtimeModule: '@example/neutral-adapter/runtime', mountExport: 'mount', hydrateExport: 'hydrate' }),
      diagnostics: () => []
    }
  } as const;
}

test('P1 defines an immutable ABI-versioned neutral adapter contract', () => {
  const adapter = defineExternalFrameworkAdapter(validAdapter());
  assert.equal(adapter.abiVersion, 1);
  assert.ok(Object.isFrozen(adapter));
  assert.ok(Object.isFrozen(adapter.extensions));
  assert.ok(Object.isFrozen(adapter.capabilities));
  assert.ok(Object.isFrozen(adapter.hooks));
});

test('P1 rejects ABI mismatch, invalid extensions and hook/capability drift', () => {
  const invalid = {
    ...validAdapter(),
    abiVersion: 99,
    extensions: ['widget', '.widget', '.widget'],
    capabilities: ['compile'] as const,
    hooks: { ...validAdapter().hooks }
  } as never;
  const diagnostics = validateExternalFrameworkAdapter(invalid);
  const codes = new Set(diagnostics.map((diagnostic) => diagnostic.code));
  assert.ok(codes.has('VX_EXTERNAL_ADAPTER_ABI_MISMATCH'));
  assert.ok(codes.has('VX_EXTERNAL_ADAPTER_EXTENSION_INVALID'));
  assert.ok(codes.has('VX_EXTERNAL_ADAPTER_DUPLICATE_EXTENSION'));
  assert.ok(codes.has('VX_EXTERNAL_ADAPTER_CAPABILITY_UNDECLARED'));
});

test('P1 is fail-closed when VX has not granted a declared capability', () => {
  const adapter = defineExternalFrameworkAdapter(validAdapter());
  assert.throws(
    () => assertExternalAdapterCapability(adapter, ['diagnostics'], 'compile'),
    (error: unknown) => error instanceof ExternalFrameworkAdapterError && error.message.includes('VX_EXTERNAL_ADAPTER_CAPABILITY_DENIED')
  );
  const context = createExternalAdapterRequestContext(adapter, {
    mode: 'development',
    target: 'client',
    rootId: 'project:test',
    grantedCapabilities: ['compile', 'diagnostics']
  });
  assert.deepEqual(context.grantedCapabilities, ['compile', 'diagnostics']);
});



test('P1 invokes hooks through the governed capability boundary and validates results', async () => {
  const adapter = defineExternalFrameworkAdapter(validAdapter());
  const context = createExternalAdapterRequestContext(adapter, {
    mode: 'production',
    target: 'client',
    rootId: 'project:test',
    grantedCapabilities: ['compile']
  });
  const result = await invokeExternalAdapterCapability(adapter, 'compile', {
    ...context,
    file: 'src/card.widget',
    source: 'export default 1'
  });
  assert.equal(result.loader, 'js');

  const bad = defineExternalFrameworkAdapter({
    ...validAdapter(),
    hooks: {
      ...validAdapter().hooks,
      compile: () => ({ code: 'x', loader: 'invalid' as never })
    }
  });
  await assert.rejects(
    () => invokeExternalAdapterCapability(bad, 'compile', {
      ...context,
      file: 'src/card.widget',
      source: 'x'
    }),
    (error: unknown) => error instanceof ExternalFrameworkAdapterError && error.message.includes('VX_EXTERNAL_ADAPTER_RESULT_INVALID')
  );
});

test('P1 ABI source contains no concrete framework or privileged-host coupling', () => {
  const source = readFileSync(resolve(root, 'packages/interop/src/adapter.ts'), 'utf8').toLowerCase();
  for (const forbidden of ['react', 'vue', 'svelte', "node:fs", "node:child_process", 'process.env', 'compiler/src/']) {
    assert.equal(source.includes(forbidden), false, `neutral ABI contains forbidden coupling '${forbidden}'`);
  }
});
