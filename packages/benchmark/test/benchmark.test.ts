import { describe, expect, it } from 'vitest';
import { compareFrameworkResults, relativeDifference, runBenchmark, summarizeSamples, type BenchmarkResult } from '../src/index.js';

const environment = { os: 'test', architecture: 'x64', cpu: 'test', cores: 1, memoryBytes: 1, node: 'test' };
const identity = { framework: 'vx' as const, version: '0.2.0', adapterVersion: '1', lockfileIntegrity: 'sha512-test' };

function recorded(overrides: Partial<BenchmarkResult> = {}): BenchmarkResult {
  return {
    schema: 'https://vx.veellv.tech/schemas/benchmark-result/v1',
    suiteVersion: 1,
    scenario: 'lists',
    identity,
    environment,
    warmupIterations: 0,
    measuredIterations: 1,
    samples: [{ value: 1, metric: 'duration-ms' }],
    metadata: {},
    ...overrides
  };
}

describe('@vx-foundation/benchmark', () => {
  it('interpolates the median and uses the sample standard deviation', () => {
    const summary = summarizeSamples([{ value: 1, metric: 'duration-ms' }, { value: 3, metric: 'duration-ms' }]);
    expect(summary.median).toBe(2);
    expect(summary.p95).toBe(2.9);
    expect(summary.standardDeviation).toBeCloseTo(Math.sqrt(2));
    expect(summarizeSamples([{ value: 10, metric: 'duration-ms' }, { value: 20, metric: 'duration-ms' }, { value: 30, metric: 'duration-ms' }, { value: 40, metric: 'duration-ms' }]).median).toBe(25);
  });

  it('keeps a zero VX baseline comparable', () => {
    expect(relativeDifference(0, 0)).toBe(0);
    expect(relativeDifference(4, 0)).toBe(Number.POSITIVE_INFINITY);
    const comparison = compareFrameworkResults([
      recorded({ samples: [{ value: 0, metric: 'duration-ms' }] }),
      recorded({ identity: { ...identity, framework: 'solid', version: '19' }, samples: [{ value: 4, metric: 'duration-ms' }] })
    ])[0];
    expect(comparison?.winner).toBe('vx');
    expect(comparison?.rows.find((row) => row.framework === 'solid')?.relativeToVX).toBe(Number.POSITIVE_INFINITY);
  });

  it('refuses mixed conditions, duplicate baselines, and median ties', () => {
    expect(() => compareFrameworkResults([recorded(), recorded({ environment: { ...environment, node: 'other' } })])).toThrow(/node differ/);
    expect(() => compareFrameworkResults([recorded(), recorded()])).toThrow(/more than one VX baseline/);
    expect(() => compareFrameworkResults([recorded({ identity: { ...identity, framework: 'solid' } })])).toThrow(/no VX baseline/);
    const tie = compareFrameworkResults([
      recorded({ samples: [{ value: 2, metric: 'duration-ms' }] }),
      recorded({ identity: { ...identity, framework: 'solid', version: '19' }, samples: [{ value: 2, metric: 'duration-ms' }] })
    ])[0];
    expect(tie?.winner).toBeNull();
  });

  it('runs adapters in order and drops warmup samples', async () => {
    const order: string[] = [];
    const result = await runBenchmark({
      identity: () => { order.push('identity'); return identity; },
      prepare: () => { order.push('prepare'); },
      execute: () => { order.push('execute'); return { value: 1, metric: 'duration-ms' }; },
      cleanup: () => { order.push('cleanup'); }
    }, 'lists', environment, { warmupIterations: 1, measuredIterations: 1 });
    expect(order).toEqual(['identity', 'prepare', 'execute', 'execute', 'cleanup']);
    expect(result.samples).toHaveLength(1);
    expect(result.identity).toBe(identity);
  });

  it('rejects an invalid sample and keeps the measurement error when cleanup fails', async () => {
    await expect(runBenchmark({
      identity: () => identity,
      execute: () => ({ value: -1, metric: 'duration-ms' })
    }, 'lists', environment, { warmupIterations: 0, measuredIterations: 1 })).rejects.toThrow(/greater than or equal to 0/);
    await expect(runBenchmark({
      identity: () => identity,
      execute: () => { throw new Error('measure failed'); },
      cleanup: () => { throw new Error('cleanup failed'); }
    }, 'lists', environment, { warmupIterations: 0, measuredIterations: 1 })).rejects.toThrow('measure failed');
  });

  it('stops on abort and timeout, then still cleans up', async () => {
    let cleaned = false;
    const controller = new AbortController();
    let markStarted: () => void = () => undefined;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    const aborted = runBenchmark({
      identity: () => identity,
      execute: (_scenario, signal) => {
        markStarted();
        return new Promise((_resolve, reject) => {
          if (signal.aborted) reject(abortReason(signal));
          signal.addEventListener('abort', () => reject(abortReason(signal)), { once: true });
        });
      },
      cleanup: () => { cleaned = true; }
    }, 'lists', environment, { signal: controller.signal, warmupIterations: 0, measuredIterations: 1, timeoutMs: 5_000 });
    await started.promise;
    controller.abort();
    await expect(aborted).rejects.toThrow(/aborted/i);
    expect(cleaned).toBe(true);

    let timedCleanup = false;
    await expect(runBenchmark({
      identity: () => identity,
      execute: () => new Promise(() => undefined),
      cleanup: () => { timedCleanup = true; }
    }, 'lists', environment, { warmupIterations: 0, measuredIterations: 1, timeoutMs: 20 })).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(timedCleanup).toBe(true);
  });
});

function abortReason(signal: AbortSignal): Error {
  if (signal.reason instanceof Error) return signal.reason;
  const error = new Error('Benchmark operation was aborted.');
  error.name = 'AbortError';
  return error;
}
