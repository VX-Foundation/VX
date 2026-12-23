import { describe, expect, it } from 'vitest';
import { createDevtoolsBridge } from '../src/bridge.js';

describe('devtools payload capture', () => {
  it('stays cheap and correct for cyclic, binary and keyed values', () => {
    const bridge = createDevtoolsBridge('app');
    const nodes = Array.from({ length: 40 }, (_unused, index) => ({ index, peers: [] as unknown[] }));
    for (const node of nodes) node.peers = nodes;
    const started = Date.now();
    const cyclic = bridge.emit('state', 'update', 's1', { graph: nodes[0] });
    const binary = bridge.emit('state', 'update', 's2', { bytes: new Uint8Array(2_000_000) });
    expect(Date.now() - started).toBeLessThan(500);
    expect(JSON.stringify(cyclic.payload)).toContain('[circular]');
    expect((binary.payload as { bytes: string }).bytes).toBe('[Uint8Array 2000000 bytes]');

    const keyed = bridge.emit('state', 'update', 's3', { when: new Date(0), tags: new Set(['a']), byId: new Map([['k', 1]]), failure: new RangeError('boom'), apiToken: 'x' });
    expect(keyed.payload).toEqual({ when: '1970-01-01T00:00:00.000Z', tags: { '[Set]': ['a'] }, byId: { '[Map]': [['k', 1]] }, failure: { name: 'RangeError', message: 'boom' }, apiToken: '[redacted]' });
  });

  it('keeps a failing transport out of the application call', () => {
    const bridge = createDevtoolsBridge('app', { send() { throw new Error('DataCloneError'); }, subscribe: () => () => undefined });
    expect(() => bridge.emit('state', 'update', 's1', { value: 1 })).not.toThrow();
  });
});
