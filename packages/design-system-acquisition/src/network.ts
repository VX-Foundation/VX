import { lookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';
import type { RemoteHttpRequest, RemoteHttpResponse, RemoteHttpTransport } from './types.js';

export const nodeHttpsTransport: RemoteHttpTransport = Object.freeze({ request: requestHttps });

async function requestHttps(input: RemoteHttpRequest): Promise<RemoteHttpResponse> {
  const addresses = await lookup(input.url.hostname, { all: true, verbatim: true });
  if (addresses.length === 0) throw new Error('VX_DESIGN_REMOTE_DNS_EMPTY: Remote host did not resolve.');
  const allowed = addresses.filter((entry) => input.allowPrivateNetwork || !isPrivateAddress(entry.address));
  if (allowed.length !== addresses.length && !input.allowPrivateNetwork) throw new Error('VX_DESIGN_REMOTE_PRIVATE_NETWORK_DENIED: Remote hostname resolves to a private, loopback, link-local, or otherwise non-public address.');
  const selected = allowed[0]; if (!selected) throw new Error('VX_DESIGN_REMOTE_DNS_DENIED: No permitted remote address remains after policy evaluation.');
  return new Promise((resolve, reject) => {
    let settled = false; const fail = (error: Error): void => { if (settled) return; settled = true; reject(error); };
    const timer = setTimeout(() => { req.destroy(new Error('VX_DESIGN_REMOTE_TIMEOUT: Remote design-system request exceeded its deadline.')); }, input.timeoutMs);
    const req = httpsRequest(input.url, {
      method: 'GET', headers: input.headers, minVersion: 'TLSv1.2', rejectUnauthorized: true, servername: input.url.hostname,
      // Node asks for the full address list when it races address families; answering with one address there is a type error at connect time.
      lookup(_hostname, lookupOptions, callback) {
        const reply = callback as (error: Error | null, address: string | { address: string; family: number }[], family?: number) => void;
        if (typeof lookupOptions === 'object' && lookupOptions?.all) reply(null, [{ address: selected.address, family: selected.family }]);
        else reply(null, selected.address, selected.family);
      }
    }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) { res.resume(); clearTimeout(timer); fail(new Error(`VX_DESIGN_REMOTE_REDIRECT_DENIED: Remote server returned redirect status ${status}.`)); return; }
      const contentLength = parseContentLength(res.headers['content-length']);
      if (contentLength !== undefined && contentLength > input.maxBytes) { res.resume(); clearTimeout(timer); fail(new Error(`VX_DESIGN_REMOTE_RESPONSE_TOO_LARGE: Remote response exceeds ${input.maxBytes} bytes.`)); return; }
      const chunks: Buffer[] = []; let size = 0;
      res.on('data', (chunk: Buffer) => { size += chunk.length; if (size > input.maxBytes) { req.destroy(new Error(`VX_DESIGN_REMOTE_RESPONSE_TOO_LARGE: Remote response exceeds ${input.maxBytes} bytes.`)); return; } chunks.push(Buffer.from(chunk)); });
      res.on('end', () => {
        clearTimeout(timer); if (settled) return; settled = true;
        const headers: Record<string,string> = Object.create(null) as Record<string,string>;
        for (const [key,value] of Object.entries(res.headers)) if (typeof value === 'string') headers[key.toLowerCase()] = value; else if (Array.isArray(value)) headers[key.toLowerCase()] = value.join(', ');
        resolve({ status, body: Buffer.concat(chunks).toString('utf8'), headers: Object.freeze(headers) });
      });
      res.on('error', (error) => { clearTimeout(timer); fail(error); });
    });
    req.setNoDelay(true); req.on('error', (error) => { clearTimeout(timer); fail(error); }); req.end();
  });
}

function parseContentLength(value: string | undefined): number | undefined { if (value === undefined) return undefined; if (!/^\d+$/u.test(value)) throw new Error('VX_DESIGN_REMOTE_CONTENT_LENGTH_INVALID: Remote Content-Length is invalid.'); const n=Number(value); if (!Number.isSafeInteger(n)) throw new Error('VX_DESIGN_REMOTE_CONTENT_LENGTH_INVALID: Remote Content-Length is invalid.'); return n; }

const privateIpv4Networks = new BlockList();
privateIpv4Networks.addSubnet('0.0.0.0', 8, 'ipv4');
privateIpv4Networks.addSubnet('10.0.0.0', 8, 'ipv4');
privateIpv4Networks.addSubnet('100.64.0.0', 10, 'ipv4');
privateIpv4Networks.addSubnet('127.0.0.0', 8, 'ipv4');
privateIpv4Networks.addSubnet('169.254.0.0', 16, 'ipv4');
privateIpv4Networks.addSubnet('172.16.0.0', 12, 'ipv4');
privateIpv4Networks.addSubnet('192.0.0.0', 24, 'ipv4');
privateIpv4Networks.addSubnet('192.0.2.0', 24, 'ipv4');
privateIpv4Networks.addSubnet('192.88.99.0', 24, 'ipv4'); // Deprecated 6to4 relay anycast.
privateIpv4Networks.addSubnet('192.168.0.0', 16, 'ipv4');
privateIpv4Networks.addSubnet('198.18.0.0', 15, 'ipv4');
privateIpv4Networks.addSubnet('198.51.100.0', 24, 'ipv4');
privateIpv4Networks.addSubnet('203.0.113.0', 24, 'ipv4');
privateIpv4Networks.addSubnet('224.0.0.0', 4, 'ipv4');
privateIpv4Networks.addSubnet('240.0.0.0', 4, 'ipv4');

const privateIpv6Networks = new BlockList();
privateIpv6Networks.addSubnet('::', 128, 'ipv6');
privateIpv6Networks.addSubnet('::1', 128, 'ipv6');
privateIpv6Networks.addSubnet('::', 96, 'ipv6'); // IPv4-compatible IPv6 and low transition space.
privateIpv6Networks.addSubnet('::ffff:0:0', 96, 'ipv6'); // IPv4-mapped IPv6 is denied as a transition representation.
privateIpv6Networks.addSubnet('100::', 64, 'ipv6'); // Discard-only prefix.
privateIpv6Networks.addSubnet('fc00::', 7, 'ipv6');
privateIpv6Networks.addSubnet('fec0::', 10, 'ipv6'); // Deprecated site-local.
privateIpv6Networks.addSubnet('fe80::', 10, 'ipv6');
privateIpv6Networks.addSubnet('ff00::', 8, 'ipv6');
privateIpv6Networks.addSubnet('2001::', 23, 'ipv6'); // IETF protocol/transition assignments including Teredo/ORCHID.
privateIpv6Networks.addSubnet('2001:db8::', 32, 'ipv6');
privateIpv6Networks.addSubnet('64:ff9b::', 96, 'ipv6'); // Well-known NAT64.
privateIpv6Networks.addSubnet('64:ff9b:1::', 48, 'ipv6'); // Local-use NAT64.
privateIpv6Networks.addSubnet('2002::', 16, 'ipv6'); // 6to4.
privateIpv6Networks.addSubnet('3ffe::', 16, 'ipv6'); // Deprecated 6bone.

export function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return privateIpv4Networks.check(address, 'ipv4');
  if (version === 6) return privateIpv6Networks.check(address, 'ipv6');
  return true;
}
