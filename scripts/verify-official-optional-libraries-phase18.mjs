import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, relative } from 'node:path';
const root = process.cwd();
const governed = ['packages/core/src','packages/compiler/src','packages/bundler/src','packages/runtime/src','packages/server/src'];
const forbidden = [
  /['"](?:react|react-dom|vue|svelte)['"]/u,
  /['"]@vitejs\/plugin-(?:react|vue)['"]/u,
  /['"]@sveltejs\/vite-plugin-svelte['"]/u,
  /['"]@vx-foundation\/(?:react|vue|svelte)(?:\/[^'"]*)?['"]/u,
  /\b(?:React|Vue|Svelte)(?:Adapter|Compiler|Runtime|Plugin|Framework)\b/u
];
const violations=[];
// The command line lives inside the core package and is where a person chooses an external framework by
// name (create, add, migrate, upgrade), so it is the one place of the core allowed to name them.
const productChoice = resolve(root,'packages/core/src/cli');
for (const base of governed) for (const file of walk(resolve(root,base))) { if (file.startsWith(productChoice)) continue; const source=readFileSync(file,'utf8'); for (const rule of forbidden) if (rule.test(source)) violations.push(`${relative(root,file)} -> ${rule}`); }
for (const pkg of ['core','compiler','bundler','runtime','server']) { const manifest=JSON.parse(readFileSync(resolve(root,`packages/${pkg}/package.json`),'utf8')); for (const field of ['dependencies','devDependencies','peerDependencies','optionalDependencies']) for (const name of Object.keys(manifest[field]??{})) if (/^(?:react|react-dom|vue|svelte|@vitejs\/plugin-(?:react|vue)|@sveltejs\/vite-plugin-svelte|@vx-foundation\/(?:react|vue|svelte))$/u.test(name)) violations.push(`packages/${pkg}/package.json -> ${field}.${name}`); }
if (violations.length) { console.error('VX_EXTERNAL_FRAMEWORK_LEGACY_COUPLING_FORBIDDEN: concrete external-framework coupling returned to VX core:\n'+violations.join('\n')); process.exit(1); }
console.log('VX Official Optional Libraries P18 verified: compiler/bundler/runtime/server/core contain no concrete React/Vue/Svelte ownership.');
function* walk(dir){for(const entry of readdirSync(dir,{withFileTypes:true})){const p=resolve(dir,entry.name);if(entry.isDirectory())yield* walk(p);else if(entry.isFile()&&/\.(?:ts|mts|js|mjs)$/u.test(entry.name))yield p;}}
