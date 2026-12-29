import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TEXT_EXTENSIONS = new Set(['.cjs', '.cts', '.d.ts', '.js', '.json', '.jsx', '.md', '.mjs', '.mts', '.ts', '.tsx', '.txt', '.vue', '.svelte', '.vx']);
const ROOTS = ['packages', 'apps', 'tests', 'docs', 'scripts', 'release', 'quality', 'rfcs'];
const EXCLUDED_PREFIXES = [
  // Generated third-party icon data: brand logos are named after the products they depict.
  'packages/icons/src/fa/definitions.ts',
  'packages/icons/src/lucide/definitions.ts',
  'packages/icons/src/heroic/definitions.ts',
  'scripts/architecture/',
  'tests/architecture/',
  'quality/official-optional-libraries/',
  'examples/official-optional-libraries/',
  'docs/framework/OFFICIAL-OPTIONAL-LIBRARIES-PHASE-',
  'apps/docs/src/',
  'scripts/verify-official-optional-libraries-phase',
  'scripts/verify-product-proof-',
  'scripts/product-proof/',
  'docs/api/',
  'apps/reference-',
  'docs/product-proof/',
  'quality/product-proof',
  'tests/product-proof/',
  'tests/playwright.product-proof',
  'release/provenance.json'
];
const EXCLUDED_SEGMENTS = new Set(['node_modules', 'dist', '.git', '.vx', 'coverage', 'playwright-report', 'test-results']);

const FRAMEWORK_PATTERNS = Object.freeze({
  react: [/(?:^|[^A-Za-z0-9_])react-dom(?:[^A-Za-z0-9_]|$)/i, /@vitejs\/plugin-react/i, /(?:^|[^A-Za-z0-9_])react(?:[^A-Za-z0-9_]|$)/i, /\.tsx(?:[^A-Za-z0-9_]|$)/i, /\.jsx(?:[^A-Za-z0-9_]|$)/i],
  vue: [/@vitejs\/plugin-vue/i, /(?:^|[^A-Za-z0-9_])vue(?:[^A-Za-z0-9_]|$)/i, /\.vue(?:[^A-Za-z0-9_]|$)/i],
  svelte: [/@sveltejs\/vite-plugin-svelte/i, /(?:^|[^A-Za-z0-9_])svelte(?:[^A-Za-z0-9_]|$)/i, /\.svelte(?:[^A-Za-z0-9_]|$)/i]
});

const PROTOCOL_PATTERNS = Object.freeze([
  /ExternalComponentDescriptor/,
  /ExternalFramework/,
  /ExternalIslandStrategy/,
  /assertExternalSerializable/,
  /normalizeExternalIslandStrategy/,
  /externalImport/,
  /data-vx-external-/,
  /emitExternal\(/,
  /externalImports/,
  /discoverExternalComponents/,
  /loadExternalFrameworkPlugins/,
  /isExternalFrameworkSource/,
  /externalWrapperModule/,
  /mountExternalIsland/,
  /activateExternalHydrationIsland/,
  /__vxExternal/,
  /mountExternal/,
  /hydration\.external-island/,
  /native-toolchain/,
  /kind:\s*['"]interop['"]/
]);

export function scanOfficialOptionalLibraryCoupling(root = process.cwd()) {
  const canonicalRoot = resolve(root);
  const files = [];
  for (const directory of ROOTS) {
    const absolute = resolve(canonicalRoot, directory);
    if (existsSync(absolute)) collectTextFiles(absolute, canonicalRoot, files);
  }

  const frameworkSpecific = [];
  const protocolTouchpoints = [];
  for (const path of files.sort()) {
    const source = readFileSync(resolve(canonicalRoot, path), 'utf8');
    const frameworks = Object.entries(FRAMEWORK_PATTERNS)
      .filter(([, patterns]) => patterns.some((pattern) => pattern.test(source)))
      .map(([framework]) => framework);
    if (frameworks.length > 0) frameworkSpecific.push(Object.freeze({ path, area: classifyArea(path), frameworks: Object.freeze(frameworks) }));
    if (PROTOCOL_PATTERNS.some((pattern) => pattern.test(source))) protocolTouchpoints.push(Object.freeze({ path, area: classifyArea(path) }));
  }

  return Object.freeze({
    version: 1,
    frameworkSpecific: Object.freeze(frameworkSpecific),
    protocolTouchpoints: Object.freeze(protocolTouchpoints),
    summary: Object.freeze({
      frameworkSpecificFiles: frameworkSpecific.length,
      protocolTouchpointFiles: protocolTouchpoints.length,
      byArea: Object.freeze(countByArea(frameworkSpecific))
    })
  });
}

function collectTextFiles(directory, root, output) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (EXCLUDED_SEGMENTS.has(entry.name)) continue;
    const absolute = resolve(directory, entry.name);
    const rel = relative(root, absolute).replaceAll('\\', '/');
    if (EXCLUDED_PREFIXES.some((prefix) => rel === prefix || rel.startsWith(prefix))) continue;
    if (entry.isDirectory()) {
      if (isOfficialOptionalLibraryDirectory(absolute, rel)) continue;
      collectTextFiles(absolute, root, output);
    }
    else if (entry.isFile() && isTextFile(entry.name)) output.push(rel);
  }
}


function isOfficialOptionalLibraryDirectory(directory, rel) {
  if (!/^packages\/[^/]+$/u.test(rel)) return false;
  const manifestPath = resolve(directory, 'package.json');
  if (!existsSync(manifestPath)) return false;
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    return manifest?.vx?.optionalLibrary?.official === true && manifest?.vx?.optionalLibrary?.authority === 'vx-foundation';
  } catch {
    return false;
  }
}

function isTextFile(name) {
  if (name === 'package.json' || name === 'README' || name === 'VERSION') return true;
  for (const extension of TEXT_EXTENSIONS) if (name.endsWith(extension)) return true;
  return false;
}

function classifyArea(path) {
  if (/(^|\/)test(s)?\//.test(path) || path.startsWith('tests/')) return 'tests';
  if (path.startsWith('packages/compiler/')) return 'compiler';
  if (path === 'packages/bundler/src/dev-server.ts') return 'dev-server';
  if (path.startsWith('packages/bundler/')) return 'bundler';
  if (path.startsWith('packages/runtime/')) return 'runtime';
  if (path.startsWith('packages/interop/')) return 'interop';
  if (path.startsWith('packages/types/')) return 'types';
  if (path.startsWith('packages/devtools/')) return 'devtools';
  if (path.startsWith('packages/benchmark/')) return 'benchmark';
  if (path.startsWith('packages/core/') || path.startsWith('packages/create-vx/')) return 'cli-templates';
  if (path.startsWith('apps/docs/')) return 'apps-docs';
  if (path.startsWith('docs/')) return 'docs';
  if (path.startsWith('release/')) return 'release';
  if (path.startsWith('quality/')) return 'quality';
  if (path.startsWith('rfcs/')) return 'rfcs';
  if (path.startsWith('scripts/')) return 'verification-scripts';
  return 'other';
}

function countByArea(entries) {
  const counts = {};
  for (const entry of entries) counts[entry.area] = (counts[entry.area] ?? 0) + 1;
  return Object.fromEntries(Object.entries(counts).sort(([left], [right]) => left.localeCompare(right)));
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  const report = scanOfficialOptionalLibraryCoupling(process.cwd());
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}
