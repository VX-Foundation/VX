import { describe, expect, it } from 'vitest';
import {
  clearServerStreams,
  dispatchServerStream,
  invalidateServerPath,
  invalidateServerQuery,
  invalidateServerTags,
  registerServerStream
} from '../src/server.js';
import { createServerStream } from '../src/client.js';
import type { RuntimeInvalidation } from '../src/invalidation.js';

describe('Server Streams & Reactive Client Streams', () => {
  it('registers and dispatches a typed server stream with progressive chunks and completion', async () => {
    clearServerStreams();

    registerServerStream(
      {
        id: 'llm:chat',
        name: 'chatStream',
        parameters: [{ name: 'prompt', type: 'string', optional: false }],
        chunkType: 'string',
        returnType: 'int',
        authorization: 'public',
        csrf: 'disabled'
      },
      async function* (_ctx, prompt: string) {
        yield `Echo 1: ${prompt}`;
        yield `Echo 2: ${prompt}`;
        yield `Echo 3: ${prompt}`;
        invalidateServerTags(['chat-history']);
        invalidateServerQuery('user-tokens');
        invalidateServerPath('/dashboard/chat', 'page');
        return 42;
      }
    );

    const request = new Request('http://vx.local/_vx/stream/chatStream', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'text/event-stream',
        origin: 'http://vx.local'
      },
      body: JSON.stringify({ args: ['Hello VX!'] })
    });

    let collectedInvalidation: RuntimeInvalidation | undefined;
    const response = await dispatchServerStream(request, {
      expectedOrigin: 'http://vx.local',
      onInvalidate: (inv) => {
        collectedInvalidation = inv;
      }
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');

    const bodyText = await response.text();
    expect(bodyText).toContain('Echo 1: Hello VX!');
    expect(bodyText).toContain('Echo 2: Hello VX!');
    expect(bodyText).toContain('Echo 3: Hello VX!');
    expect(bodyText).toContain('"value":42');
    expect(collectedInvalidation?.tags).toEqual(['chat-history']);
    expect(collectedInvalidation?.queries).toEqual(['user-tokens']);
    expect(collectedInvalidation?.paths).toEqual([{ path: '/dashboard/chat', scope: 'page' }]);
  });

  it('createServerStream client consumes chunks reactively and via async iteration', async () => {
    clearServerStreams();

    registerServerStream(
      {
        id: 'progress:task',
        name: 'taskProgress',
        parameters: [{ name: 'taskId', type: 'string', optional: false }],
        authorization: 'public',
        csrf: 'disabled'
      },
      // eslint-disable-next-line require-yield -- chunks are pushed through ctx.emit
      async function* (ctx, taskId: string) {
        ctx.emit({ step: 1, message: `Init ${taskId}` });
        ctx.emit({ step: 2, message: `Processing ${taskId}` });
        ctx.emit({ step: 3, message: `Done ${taskId}` });
        return { ok: true, id: taskId };
      }
    );

    const customFetch: typeof fetch = async (input, init) => {
      const req = input instanceof Request ? input : new Request(String(input), init);
      return dispatchServerStream(req, { expectedOrigin: 'http://vx.local' });
    };

    const stream = createServerStream<[string], { step: number; message: string }, { ok: boolean; id: string }>(
      'taskProgress',
      {
        baseUrl: 'http://vx.local',
        fetch: customFetch
      }
    );

    expect(stream.status).toBe('idle');
    expect(stream.chunks).toEqual([]);

    const execution = stream('task-100');
    expect(stream.status).toBe('streaming');
    expect(stream.streaming).toBe(true);

    const receivedChunks: Array<{ step: number; message: string }> = [];
    for await (const chunk of execution) {
      receivedChunks.push(chunk);
    }

    const finalResult = await execution;
    expect(finalResult).toEqual({ ok: true, id: 'task-100' });
    expect(receivedChunks).toHaveLength(3);
    expect(receivedChunks[0]?.message).toBe('Init task-100');
    expect(receivedChunks[2]?.message).toBe('Done task-100');

    expect(stream.status).toBe('completed');
    expect(stream.streaming).toBe(false);
    expect(stream.chunks).toHaveLength(3);
    expect(stream.latest?.message).toBe('Done task-100');
    expect(stream.data).toEqual({ ok: true, id: 'task-100' });
  });

  it('supports aborting an active stream on client', async () => {
    clearServerStreams();

    registerServerStream(
      {
        id: 'long:stream',
        name: 'longStream',
        parameters: [],
        authorization: 'public',
        csrf: 'disabled'
      },
      async function* (ctx) {
        let count = 0;
        while (!ctx.signal.aborted) {
          yield ++count;
          await new Promise((r) => setTimeout(r, 20));
        }
      }
    );

    const customFetch: typeof fetch = async (input, init) => {
      const req = input instanceof Request ? input : new Request(String(input), init);
      return dispatchServerStream(req, { expectedOrigin: 'http://vx.local' });
    };

    const stream = createServerStream<[], number, void>('longStream', {
      baseUrl: 'http://vx.local',
      fetch: customFetch
    });

    const execution = stream();
    await new Promise((r) => setTimeout(r, 50));
    execution.abort();

    await execution;
    expect(stream.status).toBe('aborted');
    expect(stream.streaming).toBe(false);
  });
});
