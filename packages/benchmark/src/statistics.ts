import type { BenchmarkSample } from './protocol.js';

export interface BenchmarkStatistics {
  count: number;
  mean: number;
  median: number;
  p75: number;
  p95: number;
  minimum: number;
  maximum: number;
  standardDeviation: number;
}

export function summarizeSamples(samples: readonly BenchmarkSample[]): BenchmarkStatistics {
  if (samples.length === 0) throw new RangeError('Cannot summarize an empty benchmark sample set.');
  const metric = samples[0]?.metric;
  if (samples.some((sample) => sample.metric !== metric || !Number.isFinite(sample.value) || sample.value < 0)) {
    throw new TypeError('Benchmark samples must use one metric and finite non-negative values.');
  }
  const values = samples.map((sample) => sample.value).sort((left, right) => left - right);
  const mean = values.reduce((total, value) => total + value, 0) / values.length;
  const varianceDivisor = values.length > 1 ? values.length - 1 : 1;
  const variance = values.reduce((total, value) => total + (value - mean) ** 2, 0) / varianceDivisor;
  const minimum = values[0] ?? 0;
  const maximum = values[values.length - 1] ?? 0;
  return Object.freeze({
    count: values.length,
    mean,
    median: percentile(values, 0.5),
    p75: percentile(values, 0.75),
    p95: percentile(values, 0.95),
    minimum,
    maximum,
    standardDeviation: Math.sqrt(variance)
  });
}

export function relativeDifference(candidate: number, baseline: number): number {
  if (!Number.isFinite(candidate) || candidate < 0 || !Number.isFinite(baseline) || baseline < 0) {
    throw new TypeError('Relative comparisons require finite non-negative values.');
  }
  if (baseline === 0) return candidate === 0 ? 0 : Number.POSITIVE_INFINITY;
  return (candidate - baseline) / baseline;
}

/** Hyndman-Fan type 7 percentile: linear interpolation over (n - 1) ranks. */
function percentile(values: readonly number[], ratio: number): number {
  const first = values[0] ?? 0;
  if (values.length === 1) return first;
  const position = (values.length - 1) * ratio;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const lowerValue = values[lower] ?? first;
  const upperValue = values[upper] ?? lowerValue;
  if (lower === upper) return lowerValue;
  return lowerValue + (upperValue - lowerValue) * (position - lower);
}
