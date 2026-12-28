import { describe, expect, it } from 'vitest';
import { hashContent } from '../src/index.js';

describe('content hashes', () => {
  it('are stable and have the requested length', () => {
    expect(hashContent('vx')).toBe(hashContent('vx'));
    expect(hashContent('vx')).not.toBe(hashContent('xv'));
    expect(hashContent('vx', 12)).toHaveLength(12);
    expect(() => hashContent('vx', 0)).toThrow(RangeError);
  });
});
