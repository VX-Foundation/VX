import { describe, expect, it } from 'vitest';
import { RedisSharedCacheBackend, redisExecutorFromSendCommand } from '../src/redis.js';

describe('RedisSharedCacheBackend', () => {
  it('uses atomic scripts and one Redis Cluster hash tag for mutations', async () => {
    const commands: readonly string[][] = [] as string[][];
    const client = {
      async sendCommand(command: readonly string[]): Promise<unknown> {
        (commands as string[][]).push([...command]);
        if (command[0] === 'EVAL') return 1;
        return null;
      }
    };
    const backend = new RedisSharedCacheBackend(redisExecutorFromSendCommand(client), { clusterHashTag: 'vx-test' });
    await backend.put('route', 'key', { value: 'value', version: 1, indexes: { tag: ['tag'] } });
    expect(commands[0]?.[0]).toBe('EVAL');
    expect(commands[0]?.[1]).toContain('vx:render-cache:put:v2');
    const redisKeys = commands[0]?.slice(3, 5) ?? [];
    expect(redisKeys.every((key) => key.includes('{vx-test}'))).toBe(true);
    expect(await backend.tryAcquireLease('route', 'key', 'owner', 1_000)).toBe(true);
    expect(commands.at(-1)?.[1]).toContain('vx:render-cache:lease-acquire:v2');
  });

  it('declares every Lua-accessed cache structure through KEYS', async () => {
    const scripts: string[] = [];
    const backend = new RedisSharedCacheBackend({
      async execute(command) {
        if (command[0] === 'EVAL') scripts.push(command[1] ?? '');
        return command[0] === 'HGET' ? null : 1;
      }
    });
    await backend.put('route', 'key', { value: 'value', version: 1, indexes: { tag: ['tag'] } });
    await backend.delete('route', 'key');
    await backend.invalidate('route', 'tag', ['tag']);
    await backend.clear('route');
    await backend.tryAcquireLease('route', 'key', 'owner', 1_000);
    await backend.renewLease('route', 'key', 'owner', 1_000);
    await backend.releaseLease('route', 'key', 'owner');
    const source = scripts.join('\n');
    expect(source).not.toMatch(/redis\.call\([^\n]+(?:entryKey|indexKey|leaseKey|Prefix)/);
    expect(source).toContain("redis.call('HGET', KEYS[1]");
    expect(source).toContain("redis.call('ZRANGEBYLEX', KEYS[2]");
    expect(source).toContain("redis.call('GET', KEYS[2]");
  });

});
