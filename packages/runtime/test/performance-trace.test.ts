import { describe, expect, it } from 'vitest';
import { createPerformanceTrace } from '../src/performance-trace.js';

describe('performance trace', () => {
  it('records spans and merges metadata at completion', () => {
    let now = 100;
    const trace = createPerformanceTrace({ traceId: 'test-trace', clock: () => now, emitDevtools: false });
    const span = trace.start('navigation', 'load route', { route: '/dashboard' });
    now = 142;
    const entry = span.end({ cache: 'warm' });

    expect(entry).toMatchObject({
      id: 'test-trace:span:1',
      phase: 'navigation',
      name: 'load route',
      startedAt: 100,
      durationMs: 42,
      metadata: { route: '/dashboard', cache: 'warm' }
    });
    expect(span.end()).toBeUndefined();
    expect(trace.snapshot().entries).toHaveLength(1);
  });

  it('keeps only the configured number of entries', () => {
    let now = 0;
    const trace = createPerformanceTrace({ traceId: 'bounded', clock: () => ++now, maxEntries: 2, emitDevtools: false });
    trace.measure('compile', 'one', 1);
    trace.measure('compile', 'two', 2);
    trace.measure('compile', 'three', 3);

    expect(trace.snapshot().entries.map((entry) => entry.name)).toEqual(['two', 'three']);
  });

  it('tracks counters and resets the trace', () => {
    let now = 10;
    const trace = createPerformanceTrace({ traceId: 'resettable', clock: () => now, emitDevtools: false });
    expect(trace.increment('cache-hit')).toBe(1);
    expect(trace.increment('cache-hit', 2)).toBe(3);
    trace.measure('cache', 'lookup', 4);
    expect(trace.snapshot().counters).toEqual({ 'cache-hit': 3 });

    now = 25;
    trace.reset();
    const snapshot = trace.snapshot();
    expect(snapshot.entries).toEqual([]);
    expect(snapshot.counters).toEqual({});
    expect(snapshot.startedAt).toBe(25);
    expect(snapshot.traceId).toBe('resettable');
  });
});
