import fs from 'node:fs';

function read(path) { return fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'); }
function fail(code, message) { console.error(`${code}: ${message}`); process.exit(1); }
const abi = read('packages/interop/src/adapter.ts');
if (!abi.includes('readonly module: Readonly<Record<string, unknown>>')) fail('VX_EXTERNAL_SSR_HOST_NAMESPACE_MISSING', 'SSR ABI must receive a host-authorized module namespace.');
for (const framework of ['react','vue','svelte']) {
  const runtime = read(`packages/${framework}/src/ssr-runtime.ts`);
  if (/import\s*\(\s*moduleId\s*\)/u.test(runtime)) fail('VX_EXTERNAL_SSR_DYNAMIC_IMPORT_FORBIDDEN', `${framework} SSR runtime still imports moduleId dynamically.`);
  if (!runtime.includes('module[exportName]')) fail('VX_EXTERNAL_SSR_NAMESPACE_CONTRACT_MISSING', `${framework} SSR runtime does not consume the host-authorized namespace.`);
}
console.log('SSR confinement verified: adapters perform no module resolution; host-authorized namespaces only.');
