/* eslint-disable @typescript-eslint/no-explicit-any -- `any` is confined to generic bounds, where `unknown` would break variance and route/job inference. */
import { createHash, randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type { DependencyKey, InferDependency, ServiceContainer } from './container.js';
import { invalidateRenderCache } from './context.js';
import { executeServerPipeline, type ServerGuard } from './guards.js';
import { createServerPlatform } from './platform.js';
import { validateWithSchema, type InferSchema, type UniversalSchema } from './schema.js';
import type { Awaitable, ServerPrincipal, ServerRequestContext } from './types.js';

const WEBSOCKET_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export type WebSocketOpcode = 0x1 | 0x2 | 0x8 | 0x9 | 0xa;

export interface DecodedWebSocketFrame {
  readonly fin: boolean;
  readonly opcode: WebSocketOpcode;
  readonly masked: boolean;
  readonly payload: Uint8Array;
}

/**
 * Computes the RFC 6455 `Sec-WebSocket-Accept` handshake key using SHA-1.
 */
export function computeWebSocketAcceptKey(secWebSocketKey: string): string {
  return createHash('sha1')
    .update(`${secWebSocketKey.trim()}${WEBSOCKET_GUID}`)
    .digest('base64');
}

/**
 * Encodes a server-to-client (unmasked) or client-to-server (optionally masked) RFC 6455 WebSocket frame.
 */
export function encodeWebSocketFrame(
  opcode: WebSocketOpcode,
  payload: string | Uint8Array,
  options: { readonly fin?: boolean; readonly maskKey?: Uint8Array } = {}
): Uint8Array {
  const finBit = options.fin === false ? 0x00 : 0x80;
  const body = typeof payload === 'string' ? new TextEncoder().encode(payload) : payload;
  const len = body.byteLength;
  const masked = Boolean(options.maskKey && options.maskKey.byteLength === 4);
  const maskBit = masked ? 0x80 : 0x00;

  let headerLength = 2;
  if (len >= 126 && len <= 0xffff) {
    headerLength += 2;
  } else if (len > 0xffff) {
    headerLength += 8;
  }
  if (masked) {
    headerLength += 4;
  }

  const frame = new Uint8Array(headerLength + len);
  frame[0] = finBit | (opcode & 0x0f);

  let offset = 2;
  if (len < 126) {
    frame[1] = maskBit | len;
  } else if (len <= 0xffff) {
    frame[1] = maskBit | 126;
    frame[2] = (len >>> 8) & 0xff;
    frame[3] = len & 0xff;
    offset = 4;
  } else {
    frame[1] = maskBit | 127;
    const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
    view.setBigUint64(2, BigInt(len), false);
    offset = 10;
  }

  if (masked && options.maskKey) {
    frame.set(options.maskKey, offset);
    offset += 4;
    for (let i = 0; i < len; i += 1) {
      frame[offset + i] = body[i]! ^ options.maskKey[i & 3]!;
    }
  } else {
    frame.set(body, offset);
  }

  return frame;
}

/**
 * Decodes one or more RFC 6455 WebSocket frames from a binary buffer, performing XOR unmasking
 * and enforcing `maxPayloadBytes`.
 */
export function decodeWebSocketFrames(
  buffer: Uint8Array,
  maxPayloadBytes = 1024 * 1024
): {
  readonly frames: readonly DecodedWebSocketFrame[];
  readonly remaining: Uint8Array;
} {
  const frames: DecodedWebSocketFrame[] = [];
  let offset = 0;

  while (offset + 2 <= buffer.byteLength) {
    const byte0 = buffer[offset]!;
    const byte1 = buffer[offset + 1]!;
    const fin = (byte0 & 0x80) !== 0;
    const opcode = (byte0 & 0x0f) as WebSocketOpcode;
    const masked = (byte1 & 0x80) !== 0;
    let payloadLength = byte1 & 0x7f;
    let headerSize = 2;

    if (payloadLength === 126) {
      if (offset + 4 > buffer.byteLength) break;
      payloadLength = (buffer[offset + 2]! << 8) | buffer[offset + 3]!;
      headerSize = 4;
    } else if (payloadLength === 127) {
      if (offset + 10 > buffer.byteLength) break;
      const view = new DataView(buffer.buffer, buffer.byteOffset + offset, 10);
      const bigLen = view.getBigUint64(2, false);
      if (bigLen > BigInt(maxPayloadBytes)) {
        throw new RangeError(`WebSocket frame payload (${bigLen.toString()} bytes) exceeds maxPayloadBytes (${maxPayloadBytes}).`);
      }
      payloadLength = Number(bigLen);
      headerSize = 10;
    }

    if (payloadLength > maxPayloadBytes) {
      throw new RangeError(`WebSocket frame payload (${payloadLength} bytes) exceeds maxPayloadBytes (${maxPayloadBytes}).`);
    }

    const maskOffset = headerSize;
    if (masked) {
      headerSize += 4;
    }

    if (offset + headerSize + payloadLength > buffer.byteLength) {
      break;
    }

    const rawPayload = buffer.subarray(offset + headerSize, offset + headerSize + payloadLength);
    const payload = new Uint8Array(payloadLength);
    if (masked) {
      const maskKey = buffer.subarray(offset + maskOffset, offset + maskOffset + 4);
      for (let i = 0; i < payloadLength; i += 1) {
        payload[i] = rawPayload[i]! ^ maskKey[i & 3]!;
      }
    } else {
      payload.set(rawPayload);
    }

    frames.push(
      Object.freeze({
        fin,
        opcode,
        masked,
        payload
      })
    );
    offset += headerSize + payloadLength;
  }

  return Object.freeze({
    frames: Object.freeze(frames),
    remaining: buffer.subarray(offset)
  });
}

export type ResolvedChannelDeps<TInject extends Record<string, DependencyKey>> = {
  readonly [K in keyof TInject]: InferDependency<TInject[K]>;
};

export interface WebSocketConnection<TOutgoing = unknown> {
  readonly id: string;
  readonly context: ServerRequestContext;
  readonly rooms: ReadonlySet<string>;
  send(message: TOutgoing): void;
  join(room: string): void;
  leave(room: string): void;
  close(code?: number, reason?: string): void;
}

export interface ChannelConnectionContext<
  TOutgoing = unknown,
  TInject extends Record<string, DependencyKey> = Record<string, never>
> {
  readonly socket: WebSocketConnection<TOutgoing>;
  readonly context: ServerRequestContext;
  readonly deps: ResolvedChannelDeps<TInject>;
  broadcast(room: string, message: TOutgoing, options?: { readonly excludeSelf?: boolean }): void;
}

export interface ChannelMessageContext<
  TIncoming = unknown,
  TOutgoing = unknown,
  TInject extends Record<string, DependencyKey> = Record<string, never>
> extends ChannelConnectionContext<TOutgoing, TInject> {
  readonly data: TIncoming;
}

export interface ChannelDefinitionOptions<
  TPath extends string = string,
  TIncomingSchema extends UniversalSchema | undefined = UniversalSchema | undefined,
  TOutgoingSchema extends UniversalSchema | undefined = UniversalSchema | undefined,
  TInject extends Record<string, DependencyKey> = Record<string, never>
> {
  readonly id?: string;
  readonly path: TPath;
  readonly incomingSchema?: TIncomingSchema;
  readonly outgoingSchema?: TOutgoingSchema;
  readonly guards?: readonly ServerGuard<any>[];
  readonly inject?: TInject;
  readonly maxPayloadBytes?: number;
  /**
   * Browser origins allowed to open this channel. By default a connection that carries an
   * Origin header is accepted only when its host matches the request Host, which prevents
   * other sites from opening an authenticated socket with the visitor's cookies. List extra
   * origins (scheme://host[:port]) here, or pass '*' to accept any origin.
   */
  readonly allowedOrigins?: readonly string[] | '*';
  readonly invalidateTags?: readonly string[];
  readonly invalidateQueries?: readonly string[];
  readonly onConnect?: (
    ctx: ChannelConnectionContext<
      TOutgoingSchema extends UniversalSchema ? InferSchema<TOutgoingSchema> : unknown,
      TInject
    >
  ) => Awaitable<void>;
  readonly onMessage: (
    ctx: ChannelMessageContext<
      TIncomingSchema extends UniversalSchema ? InferSchema<TIncomingSchema> : unknown,
      TOutgoingSchema extends UniversalSchema ? InferSchema<TOutgoingSchema> : unknown,
      TInject
    >
  ) => Awaitable<void>;
  readonly onClose?: (
    ctx: ChannelConnectionContext<
      TOutgoingSchema extends UniversalSchema ? InferSchema<TOutgoingSchema> : unknown,
      TInject
    > & { readonly code: number; readonly reason: string }
  ) => Awaitable<void>;
}

export interface TestWebSocketClient<TIncoming = unknown, TOutgoing = unknown> {
  readonly socketId: string;
  readonly received: readonly TOutgoing[];
  readonly closed: boolean;
  send(payload: TIncoming): Promise<void>;
  close(code?: number, reason?: string): Promise<void>;
}

export interface ConnectChannelClientOptions<TOutgoing = unknown> {
  readonly request?: Request;
  readonly container?: ServiceContainer;
  readonly principal?: ServerPrincipal;
  readonly locals?: Record<string, unknown>;
  readonly onServerMessage?: (message: TOutgoing) => void;
}

export interface HandleUpgradeChannelOptions {
  readonly container?: ServiceContainer;
  readonly locals?: Record<string, unknown>;
}

export interface ServerChannel<
  TPath extends string = string,
  TIncoming = unknown,
  TOutgoing = unknown
> {
  readonly id: string;
  readonly path: TPath;
  broadcast(room: string, message: TOutgoing, options?: { readonly excludeSocketId?: string }): Promise<void>;
  connectClient(options?: ConnectChannelClientOptions<TOutgoing>): Promise<TestWebSocketClient<TIncoming, TOutgoing>>;
  handleUpgrade(
    req: IncomingMessage,
    socket: Duplex,
    head: Uint8Array,
    options?: HandleUpgradeChannelOptions
  ): Promise<boolean>;
}

async function buildHandshakeContext(
  request: Request,
  locals: Record<string, unknown> = {}
): Promise<ServerRequestContext> {
  let captured: ServerRequestContext | undefined;
  const platform = createServerPlatform(
    (ctx) => {
      captured = ctx;
      return new Response(null, { status: 200 });
    },
    {
      createLocals: () => ({ ...locals })
    }
  );
  await platform.handle(request);
  return captured!;
}

/**
 * Defines a realtime typed WebSocket channel integrated with VX Guards, DI `ServiceContainer`,
 * `UniversalSchema` validation, Room pub/sub, and Render Fabric cache invalidation.
 */
export function defineChannel<
  const TPath extends string,
  TIncomingSchema extends UniversalSchema | undefined = undefined,
  TOutgoingSchema extends UniversalSchema | undefined = undefined,
  TInject extends Record<string, DependencyKey> = Record<string, never>
>(
  options: ChannelDefinitionOptions<TPath, TIncomingSchema, TOutgoingSchema, TInject>
): ServerChannel<
  TPath,
  TIncomingSchema extends UniversalSchema ? InferSchema<TIncomingSchema> : unknown,
  TOutgoingSchema extends UniversalSchema ? InferSchema<TOutgoingSchema> : unknown
> {
  type TIncoming = TIncomingSchema extends UniversalSchema ? InferSchema<TIncomingSchema> : unknown;
  type TOutgoing = TOutgoingSchema extends UniversalSchema ? InferSchema<TOutgoingSchema> : unknown;

  const channelId = options.id ?? `vx.channel:${options.path}`;
  const maxPayloadBytes = options.maxPayloadBytes ?? 1024 * 1024;
  const activeSockets = new Map<string, { conn: WebSocketConnection<TOutgoing>; rooms: Set<string> }>();

  const validateOutgoing = async (message: TOutgoing): Promise<TOutgoing> => {
    if (!options.outgoingSchema) return message;
    return (await validateWithSchema(options.outgoingSchema, message, { source: 'websocket.outgoing' })) as TOutgoing;
  };

  const broadcastToRoom = async (
    room: string,
    message: TOutgoing,
    broadcastOpts?: { readonly excludeSocketId?: string }
  ): Promise<void> => {
    const validated = await validateOutgoing(message);
    for (const [id, entry] of activeSockets) {
      if (broadcastOpts?.excludeSocketId && id === broadcastOpts.excludeSocketId) continue;
      if (entry.rooms.has(room)) {
        entry.conn.send(validated);
      }
    }
  };

  const resolveDeps = async (container?: ServiceContainer): Promise<ResolvedChannelDeps<TInject>> => {
    const resolved: Record<string, unknown> = {};
    if (options.inject && container) {
      for (const [key, token] of Object.entries(options.inject)) {
        resolved[key] = await container.resolve(token);
      }
    }
    return Object.freeze(resolved) as ResolvedChannelDeps<TInject>;
  };

  const runHandshakeGuards = async (context: ServerRequestContext, container?: ServiceContainer): Promise<void> => {
    if (!options.guards?.length) return;
    const response = await executeServerPipeline({
      context,
      ...(container ? { container } : {}),
      guards: options.guards,
      handler: () => new Response(null, { status: 200 })
    });
    if (response.status >= 400) {
      throw new Error(`WebSocket channel '${channelId}' guard rejected handshake with status ${response.status}.`);
    }
  };

  const channel: ServerChannel<TPath, TIncoming, TOutgoing> = {
    id: channelId,
    path: options.path,
    broadcast: broadcastToRoom,

    async connectClient(connectOptions: ConnectChannelClientOptions<TOutgoing> = {}) {
      const request =
        connectOptions.request ??
        new Request(`http://vx.local${options.path.startsWith('/') ? options.path : `/${options.path}`}`, {
          headers: {
            upgrade: 'websocket',
            connection: 'Upgrade',
            'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
            'sec-websocket-version': '13'
          }
        });
      const context = await buildHandshakeContext(request, {
        ...connectOptions.locals,
        ...(connectOptions.principal ? { principal: connectOptions.principal } : {})
      });

      await runHandshakeGuards(context, connectOptions.container);

      const deps = await resolveDeps(connectOptions.container);
      const socketId = randomUUID();
      const rooms = new Set<string>();
      const received: TOutgoing[] = [];
      let isClosed = false;

      const conn: WebSocketConnection<TOutgoing> = Object.freeze({
        id: socketId,
        context,
        get rooms() {
          return rooms;
        },
        send(message: TOutgoing) {
          if (isClosed) return;
          if (options.outgoingSchema) {
            void validateOutgoing(message).then((validated) => {
              received.push(validated);
              connectOptions.onServerMessage?.(validated);
            });
          } else {
            received.push(message);
            connectOptions.onServerMessage?.(message);
          }
        },
        join(room: string) {
          rooms.add(room);
        },
        leave(room: string) {
          rooms.delete(room);
        },
        close() {
          isClosed = true;
          activeSockets.delete(socketId);
        }
      });

      activeSockets.set(socketId, { conn, rooms });

      const baseCtx: ChannelConnectionContext<TOutgoing, TInject> = Object.freeze({
        socket: conn,
        context,
        deps,
        broadcast(room: string, message: TOutgoing, bOpts?: { readonly excludeSelf?: boolean }) {
          void broadcastToRoom(room, message, bOpts?.excludeSelf ? { excludeSocketId: socketId } : undefined);
        }
      });

      if (options.onConnect) {
        await options.onConnect(baseCtx);
      }

      return Object.freeze({
        socketId,
        get received() {
          return received;
        },
        get closed() {
          return isClosed;
        },
        async send(rawPayload: TIncoming) {
          if (isClosed) throw new Error('WebSocket connection is closed.');
          const data = options.incomingSchema
            ? ((await validateWithSchema(options.incomingSchema, rawPayload, { source: 'websocket.incoming' })) as TIncoming)
            : rawPayload;
          await options.onMessage({
            ...baseCtx,
            data
          });
          if (options.invalidateTags?.length || options.invalidateQueries?.length) {
            await invalidateRenderCache({
              ...(options.invalidateTags?.length ? { tags: options.invalidateTags } : {}),
              ...(options.invalidateQueries?.length ? { queries: options.invalidateQueries } : {})
            });
          }
        },
        async close(code = 1000, reason = 'Normal Closure') {
          if (isClosed) return;
          isClosed = true;
          activeSockets.delete(socketId);
          if (options.onClose) {
            await options.onClose({ ...baseCtx, code, reason });
          }
        }
      });
    },

    async handleUpgrade(
      req: IncomingMessage,
      socket: Duplex,
      head: Uint8Array,
      upgradeOptions: HandleUpgradeChannelOptions = {}
    ) {
      const upgradeHeader = req.headers.upgrade?.toLowerCase();
      const secKey = req.headers['sec-websocket-key'];
      if (upgradeHeader !== 'websocket' || typeof secKey !== 'string' || !secKey.trim()) {
        socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return false;
      }

      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
        else if (Array.isArray(v)) headers.set(k, v.join(', '));
      }
      const reject = (status: string): false => {
        socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
        socket.destroy();
        return false;
      };

      // The Host header and request target are attacker-controlled. Building the handshake
      // URL must never throw out of this handler: an unhandled rejection in an `upgrade`
      // listener terminates the process.
      const host = req.headers.host?.trim();
      if (host !== undefined && !isValidUpgradeHost(host)) return reject('400 Bad Request');
      let request: Request;
      try {
        const target = req.url && req.url.startsWith('/') && !req.url.startsWith('//') ? req.url : options.path;
        request = new Request(`http://${host ?? 'vx.local'}${target}`, { method: 'GET', headers });
      } catch {
        return reject('400 Bad Request');
      }
      if (!isAllowedUpgradeOrigin(req.headers.origin, host, options.allowedOrigins)) return reject('403 Forbidden');

      let context: Awaited<ReturnType<typeof buildHandshakeContext>>;
      try {
        context = await buildHandshakeContext(request, upgradeOptions.locals ?? {});
        await runHandshakeGuards(context, upgradeOptions.container);
      } catch {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return false;
      }

      const acceptKey = computeWebSocketAcceptKey(secKey);
      socket.write(
        [
          'HTTP/1.1 101 Switching Protocols',
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Accept: ${acceptKey}`,
          '\r\n'
        ].join('\r\n')
      );

      const deps = await resolveDeps(upgradeOptions.container);
      const socketId = randomUUID();
      const rooms = new Set<string>();
      let isClosed = false;

      const conn: WebSocketConnection<TOutgoing> = Object.freeze({
        id: socketId,
        context,
        get rooms() {
          return rooms;
        },
        send(message: TOutgoing) {
          if (isClosed) return;
          const text = typeof message === 'string' ? message : JSON.stringify(message);
          socket.write(encodeWebSocketFrame(0x1, text));
        },
        join(room: string) {
          rooms.add(room);
        },
        leave(room: string) {
          rooms.delete(room);
        },
        close(code = 1000, reason = '') {
          if (isClosed) return;
          isClosed = true;
          activeSockets.delete(socketId);
          const reasonBytes = new TextEncoder().encode(reason);
          const closePayload = new Uint8Array(2 + reasonBytes.byteLength);
          closePayload[0] = (code >>> 8) & 0xff;
          closePayload[1] = code & 0xff;
          closePayload.set(reasonBytes, 2);
          socket.write(encodeWebSocketFrame(0x8, closePayload));
          socket.end();
        }
      });

      activeSockets.set(socketId, { conn, rooms });

      const baseCtx: ChannelConnectionContext<TOutgoing, TInject> = Object.freeze({
        socket: conn,
        context,
        deps,
        broadcast(room: string, message: TOutgoing, bOpts?: { readonly excludeSelf?: boolean }) {
          void broadcastToRoom(room, message, bOpts?.excludeSelf ? { excludeSocketId: socketId } : undefined);
        }
      });

      if (options.onConnect) {
        await options.onConnect(baseCtx);
      }

      let pending: Uint8Array = head.byteLength > 0 ? new Uint8Array(head) : new Uint8Array(0);
      const decoder = new TextDecoder();

      const processBuffer = async (chunk: Uint8Array) => {
        const merged = new Uint8Array(pending.byteLength + chunk.byteLength);
        merged.set(pending, 0);
        merged.set(chunk, pending.byteLength);
        const decoded = decodeWebSocketFrames(merged, maxPayloadBytes);
        pending = new Uint8Array(decoded.remaining);

        for (const frame of decoded.frames) {
          if (frame.opcode === 0x9) {
            socket.write(encodeWebSocketFrame(0xa, frame.payload));
          } else if (frame.opcode === 0x8) {
            conn.close(1000, 'Client closed');
          } else if (frame.opcode === 0x1 || frame.opcode === 0x2) {
            const rawText = decoder.decode(frame.payload);
            const parsed = JSON.parse(rawText) as unknown;
            const data = options.incomingSchema
              ? ((await validateWithSchema(options.incomingSchema, parsed, { source: 'websocket.incoming' })) as TIncoming)
              : (parsed as TIncoming);
            await options.onMessage({ ...baseCtx, data });
          }
        }
      };

      socket.on('data', (chunk: Buffer) => {
        void processBuffer(new Uint8Array(chunk)).catch(() => {
          conn.close(1009, 'Protocol or payload error');
        });
      });

      socket.on('close', () => {
        if (!isClosed) {
          isClosed = true;
          activeSockets.delete(socketId);
          if (options.onClose) {
            void Promise.resolve(options.onClose({ ...baseCtx, code: 1000, reason: 'Socket closed' }));
          }
        }
      });

      return true;
    }
  };

  return Object.freeze(channel);
}

function isValidUpgradeHost(host: string): boolean {
  return host.length <= 255 && /^(?:\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9.-]+)(?::\d{1,5})?$/.test(host);
}

function isAllowedUpgradeOrigin(
  origin: string | undefined,
  host: string | undefined,
  allowedOrigins: readonly string[] | '*' | undefined
): boolean {
  // Non-browser clients do not send Origin and cannot ride on a visitor's cookies.
  if (origin === undefined) return true;
  if (allowedOrigins === '*') return true;
  if (allowedOrigins?.includes(origin)) return true;
  if (!host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}
