// A registry for the packages of this repository, for proofs that must install them the way a
// project does: by name and version, through the package manager. It answers only the
// `@vx-foundation` scope, from archives made by `pnpm pack`; a proof points that scope at it in
// the `.npmrc` of a project and every other package still comes from the public registry.
//
// Usage: node local-registry.mjs <folder with .tgz archives> <port>
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const [folder, portArgument] = process.argv.slice(2);
const port = Number(portArgument);
if (!folder || !Number.isInteger(port)) throw new Error('Usage: node local-registry.mjs <folder with .tgz archives> <port>');
const origin = `http://127.0.0.1:${port}`;

/** The `package/package.json` of an archive: the manifest as it is published. */
function publishedManifest(archive) {
  const tar = gunzipSync(archive);
  for (let offset = 0; offset + 512 <= tar.length;) {
    const name = tar.subarray(offset, offset + 100).toString('utf8').replace(/\0.*$/su, '');
    if (!name) break;
    const size = Number.parseInt(tar.subarray(offset + 124, offset + 136).toString('utf8').replace(/\0.*$/su, '').trim(), 8);
    if (name === 'package/package.json') return JSON.parse(tar.subarray(offset + 512, offset + 512 + size).toString('utf8'));
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  throw new Error('An archive has no package/package.json.');
}

const packuments = new Map();
const tarballs = new Map();
for (const file of readdirSync(folder).filter((name) => name.endsWith('.tgz'))) {
  const archive = readFileSync(join(folder, file));
  const manifest = publishedManifest(archive);
  if (!String(manifest.name).startsWith('@vx-foundation/')) continue;
  tarballs.set(file, archive);
  const published = '2020-01-01T00:00:00.000Z';
  packuments.set(manifest.name, {
    name: manifest.name,
    'dist-tags': { latest: manifest.version },
    time: { created: published, modified: published, [manifest.version]: published },
    versions: {
      [manifest.version]: {
        ...manifest,
        dist: { tarball: `${origin}/-/archive/${encodeURIComponent(file)}`, integrity: `sha512-${createHash('sha512').update(archive).digest('base64')}`, shasum: createHash('sha1').update(archive).digest('hex') }
      }
    }
  });
}

createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url ?? '/', origin).pathname);
  if (path.startsWith('/-/archive/')) {
    const archive = tarballs.get(path.slice('/-/archive/'.length));
    if (!archive) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': archive.length }).end(archive);
    return;
  }
  // `/@vx-foundation/core` and `/@vx-foundation/core/0.4.0`, as package managers and `npm view` ask.
  const [, scope, name, version] = path.split('/');
  const packument = packuments.get(`${scope}/${name}`);
  const body = packument && version ? packument.versions[version] ?? packument.versions[packument['dist-tags'][version]] : packument;
  if (!body) { response.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'Not found' })); return; }
  response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}).listen(port, '127.0.0.1', () => console.log(`registry ready ${origin} ${packuments.size} packages`));
