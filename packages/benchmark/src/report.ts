import { ALL_FRAMEWORKS, type BenchmarkFramework, type BenchmarkResult, type BenchmarkScenario } from './protocol.js';
import { relativeDifference, summarizeSamples, type BenchmarkStatistics } from './statistics.js';

const RESULT_SCHEMA = 'https://vx.veellv.tech/schemas/benchmark-result/v1';

export interface BenchmarkRunConditions {
  warmupIterations: number;
  measuredIterations: number;
  os: string;
  architecture: string;
  cpu: string;
  cores: number;
  memoryBytes: number;
  node: string;
  browser?: string;
  commit?: string;
  dirty?: boolean;
}

export interface ScenarioComparison {
  scenario: BenchmarkScenario;
  metric: string;
  winner: BenchmarkFramework | null;
  conditions: BenchmarkRunConditions;
  rows: readonly {
    framework: BenchmarkFramework;
    version: string;
    median: number;
    p95: number;
    relativeToVX: number;
  }[];
}

export function compareFrameworkResults(results: readonly BenchmarkResult[]): readonly ScenarioComparison[] {
  const prepared = results.map((result) => prepare(result));
  const groups = new Map<string, PreparedResult[]>();
  for (const entry of prepared) {
    const key = `${entry.result.scenario}:${entry.metric}`;
    const group = groups.get(key) ?? [];
    group.push(entry);
    groups.set(key, group);
  }

  const output: ScenarioComparison[] = [];
  for (const group of groups.values()) {
    const scenario = group[0]!.result.scenario;
    const mismatched = mismatchedConditions(group);
    if (mismatched.length > 0) {
      throw new Error(`Scenario '${scenario}' is not comparable: ${mismatched.join(', ')} differ.`);
    }
    const baselines = group.filter((entry) => entry.result.identity.framework === 'vx');
    if (baselines.length === 0) throw new Error(`Scenario '${scenario}' has no VX baseline.`);
    if (baselines.length > 1) throw new Error(`Scenario '${scenario}' has more than one VX baseline.`);
    const vxMedian = baselines[0]!.summary.median;
    const rows = group
      .map((entry) => ({
        framework: entry.result.identity.framework,
        version: entry.result.identity.version,
        median: entry.summary.median,
        p95: entry.summary.p95,
        relativeToVX: relativeDifference(entry.summary.median, vxMedian)
      }))
      .sort((left, right) => left.median - right.median || left.framework.localeCompare(right.framework));
    const lowest = rows[0]!.median;
    const leaders = rows.filter((row) => row.median === lowest);
    output.push({
      scenario,
      metric: group[0]!.metric,
      winner: leaders.length === 1 ? leaders[0]!.framework : null,
      conditions: conditionsOf(group[0]!.result),
      rows: Object.freeze(rows)
    });
  }
  return Object.freeze(output.sort((left, right) => left.scenario.localeCompare(right.scenario) || left.metric.localeCompare(right.metric)));
}

interface PreparedResult {
  result: BenchmarkResult;
  summary: BenchmarkStatistics;
  metric: string;
  signature: ReadonlyMap<string, string>;
}

function prepare(result: BenchmarkResult): PreparedResult {
  if (result.schema !== RESULT_SCHEMA || result.suiteVersion !== 1) throw new Error('Benchmark result schema is not supported.');
  if (!(ALL_FRAMEWORKS as readonly string[]).includes(result.identity.framework)) {
    throw new TypeError('Benchmark identity framework is not recognized.');
  }
  if (typeof result.identity.version !== 'string' || result.identity.version.length === 0) {
    throw new TypeError('Benchmark identity version must be a non-empty string.');
  }
  if (!Number.isSafeInteger(result.measuredIterations) || result.samples.length !== result.measuredIterations) {
    throw new Error(`Scenario '${result.scenario}' recorded ${result.samples.length} samples for ${result.measuredIterations} measured iterations.`);
  }
  const summary = summarizeSamples(result.samples);
  const metric = result.samples[0]!.metric;
  return { result, summary, metric, signature: conditionSignature(result) };
}

function conditionSignature(result: BenchmarkResult): ReadonlyMap<string, string> {
  const environment = result.environment;
  return new Map([
    ['schema', result.schema],
    ['suiteVersion', String(result.suiteVersion)],
    ['warmupIterations', String(result.warmupIterations)],
    ['measuredIterations', String(result.measuredIterations)],
    ['os', environment.os],
    ['architecture', environment.architecture],
    ['cpu', environment.cpu],
    ['cores', String(environment.cores)],
    ['memoryBytes', String(environment.memoryBytes)],
    ['node', environment.node],
    ['browser', environment.browser ?? ''],
    ['commit', environment.commit ?? ''],
    ['dirty', environment.dirty === undefined ? '' : String(environment.dirty)]
  ]);
}

function mismatchedConditions(group: readonly PreparedResult[]): string[] {
  const baseline = group[0]!.signature;
  const mismatched = new Set<string>();
  for (const entry of group.slice(1)) {
    for (const [key, value] of baseline) {
      if (entry.signature.get(key) !== value) mismatched.add(key);
    }
  }
  return [...mismatched];
}

function conditionsOf(result: BenchmarkResult): BenchmarkRunConditions {
  return {
    warmupIterations: result.warmupIterations,
    measuredIterations: result.measuredIterations,
    os: result.environment.os,
    architecture: result.environment.architecture,
    cpu: result.environment.cpu,
    cores: result.environment.cores,
    memoryBytes: result.environment.memoryBytes,
    node: result.environment.node,
    ...(result.environment.browser === undefined ? {} : { browser: result.environment.browser }),
    ...(result.environment.commit === undefined ? {} : { commit: result.environment.commit }),
    ...(result.environment.dirty === undefined ? {} : { dirty: result.environment.dirty })
  };
}
