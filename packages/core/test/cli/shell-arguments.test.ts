import { describe, expect, it } from 'vitest';
import { shellSafeArguments } from '../../src/cli/commands/workspace.js';

describe('shellSafeArguments', () => {
  it('passes arguments through untouched when no shell is involved', () => {
    expect(shellSafeArguments(['run', 'test', '--filter', 'a & b'], 'linux')).toEqual(['run', 'test', '--filter', 'a & b']);
  });

  it('quotes Windows arguments that contain whitespace', () => {
    expect(shellSafeArguments(['run', 'test', '--filter', 'my suite', ''], 'win32')).toEqual(['run', 'test', '--filter', '"my suite"', '""']);
  });

  it('refuses Windows arguments that cmd.exe would interpret', () => {
    for (const hostile of ['a & calc', 'a | b', 'a > out.txt', '%PATH%', 'a "b" c', 'a^b', 'line\nbreak']) {
      expect(() => shellSafeArguments(['run', 'test', '--filter', hostile], 'win32')).toThrow(/cannot be passed safely/);
    }
  });
});
