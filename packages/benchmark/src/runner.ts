import { ALL_FRAMEWORKS, ALL_SCENARIOS, type BenchmarkAdapter, type BenchmarkEnvironment, type BenchmarkMetric, type BenchmarkResult, type BenchmarkSample, type BenchmarkScenario, type FrameworkIdentity } from './protocol.js';

const METRICS = new Set<BenchmarkMetric>(['duration-ms', 'memory-bytes', 'bundle-bytes', 'first-byte-ms', 'hydration-ms', 'hmr-ms']);

export async function runBenchmark(
  adapter: BenchmarkAdapter,
  scenario: BenchmarkScenario,
  environment: BenchmarkEnvironment,
  options: {
    warmupIterations?: number;
    measuredIterations?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
    metadata?: Readonly<Record<string, string | number | boolean>>;
  } = {}
): Promise<BenchmarkResult> {
  if (!(ALL_SCENARIOS as readonly string[]).includes(scenario)) throw new TypeError('Benchmark scenario is not recognized.');
  const warmupIterations = count(options.warmupIterations, 5, 'warmupIterations', 0);
  const measuredIterations = count(options.measuredIterations, 30, 'measuredIterations', 1);
  const timeoutMs = count(options.timeoutMs, 60_000, 'timeoutMs', 1);
  readEnvironment(environment);
  const controller = new AbortController();
  const unlink = link(options.signal, controller);
  let primary: unknown;
  let outcome: BenchmarkResult | undefined;
  try {
    const identity = readIdentity(await within(Promise.resolve(adapter.identity()), timeoutMs, controller));
    await within(Promise.resolve(adapter.prepare?.(scenario, controller.signal)), timeoutMs, controller);
    let metric: BenchmarkMetric | undefined;
    const measureOnce = async (): Promise<BenchmarkSample> => {
      const sample = await within(Promise.resolve(adapter.execute(scenario, controller.signal)), timeoutMs, controller);
      metric = readSample(sample, metric);
      return sample;
    };
    for (let index = 0; index < warmupIterations; index += 1) await measureOnce();
    const samples: BenchmarkSample[] = [];
    for (let index = 0; index < measuredIterations; index += 1) samples.push(await measureOnce());
    outcome = Object.freeze({
      schema: 'https://vx.veellv.tech/schemas/benchmark-result/v1',
      suiteVersion: 1 as const,
      scenario,
      identity,
      environment,
      warmupIterations,
      measuredIterations,
      samples: Object.freeze(samples),
      metadata: Object.freeze({ ...options.metadata })
    });
  } catch (caught) {
    primary = caught;
  } finally {
    unlink();
    try {
      await settleCleanup(adapter, scenario, timeoutMs);
    } catch (cleanupError) {
      if (primary === undefined) primary = cleanupError;
    }
  }
  if (primary !== undefined) throw primary;
  if (outcome === undefined) throw new Error('Benchmark finished without a result.');
  return outcome;
}

async function settleCleanup(adapter: BenchmarkAdapter, scenario: BenchmarkScenario, timeoutMs: number): Promise<void> {
  const controller = new AbortController();
  await within(Promise.resolve(adapter.cleanup?.(scenario)), timeoutMs, controller);
}

async function within<T>(operation: Promise<T>, timeoutMs: number, controller: AbortController): Promise<T> {
  const signal = controller.signal;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<T>((resolve, reject) => {
      let settled = false;
      const finish = (settle: () => void) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        settle();
      };
      const onAbort = () => finish(() => reject(abortError(signal)));
      if (signal.aborted) {
        finish(() => reject(abortError(signal)));
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      timer = setTimeout(() => {
        const error = new Error(`Benchmark operation exceeded ${timeoutMs} ms.`);
        error.name = 'TimeoutError';
        if (!signal.aborted) controller.abort(error);
        finish(() => reject(error));
      }, timeoutMs);
      operation.then(
        (value) => finish(() => resolve(value)),
        (error: unknown) => finish(() => reject(error))
      );
    });
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function link(source: AbortSignal | undefined, target: AbortController): () => void {
  if (!source) return () => undefined;
  if (source.aborted) target.abort(source.reason);
  const listener = () => target.abort(source.reason);
  source.addEventListener('abort', listener, { once: true });
  return () => source.removeEventListener('abort', listener);
}

function abortError(signal: AbortSignal): Error {
  if (signal.reason instanceof Error) return signal.reason;
  const error = new Error('Benchmark operation was aborted.');
  error.name = 'AbortError';
  return error;
}

function count(value: number | undefined, fallback: number, name: string, minimum: number): number {
  const resolved = value ?? fallback;
  if (!Number.isSafeInteger(resolved) || resolved < minimum) {
    throw new TypeError(`${name} must be a safe integer greater than or equal to ${minimum}.`);
  }
  return resolved;
}

function readEnvironment(environment: BenchmarkEnvironment): void {
  for (const key of ['os', 'architecture', 'cpu', 'node'] as const) {
    if (typeof environment[key] !== 'string' || environment[key].length === 0) {
      throw new TypeError(`Benchmark environment ${key} must be a non-empty string.`);
    }
  }
  if (!Number.isSafeInteger(environment.cores) || environment.cores < 1) {
    throw new TypeError('Benchmark environment cores must be a safe integer greater than or equal to 1.');
  }
  if (!Number.isSafeInteger(environment.memoryBytes) || environment.memoryBytes < 0) {
    throw new TypeError('Benchmark environment memoryBytes must be a safe integer greater than or equal to 0.');
  }
}

function readIdentity(value: FrameworkIdentity): FrameworkIdentity {
  if (value === null || typeof value !== 'object') throw new TypeError('Benchmark identity must be an object.');
  if (!(ALL_FRAMEWORKS as readonly string[]).includes(value.framework)) {
    throw new TypeError('Benchmark identity framework is not recognized.');
  }
  for (const key of ['version', 'adapterVersion', 'lockfileIntegrity'] as const) {
    if (typeof value[key] !== 'string' || value[key].length === 0) {
      throw new TypeError(`Benchmark identity ${key} must be a non-empty string.`);
    }
  }
  return value;
}

function readSample(value: BenchmarkSample, expectedMetric: BenchmarkMetric | undefined): BenchmarkMetric {
  if (value === null || typeof value !== 'object') throw new TypeError('Benchmark sample must be an object.');
  if (!METRICS.has(value.metric)) throw new TypeError('Benchmark sample metric is not recognized.');
  if (!Number.isFinite(value.value) || value.value < 0) {
    throw new TypeError('Benchmark sample value must be a finite number greater than or equal to 0.');
  }
  if (expectedMetric !== undefined && value.metric !== expectedMetric) {
    throw new TypeError(`Benchmark sample metric must stay ${expectedMetric}.`);
  }
  return value.metric;
}
