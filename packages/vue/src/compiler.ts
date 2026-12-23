import { compileScript, compileTemplate, parse, rewriteDefault } from 'vue/compiler-sfc';
import type {
  ExternalAdapterCompileRequest,
  ExternalAdapterCompileResult,
  ExternalAdapterDiagnostic,
  ExternalAdapterDiagnosticLocation,
  ExternalAdapterSourceMapRequest,
  ExternalAdapterSourceMapResult,
  ExternalAdapterTransformRequest,
  ExternalAdapterTransformResult
} from '@vx-foundation/interop/adapter';
import { assertVueSource } from './source-contract.js';

type VueLoader = ExternalAdapterCompileResult['loader'];
interface VueCompileOutput {
  readonly code: string;
  readonly loader: VueLoader;
  readonly map?: string;
  readonly diagnostics: readonly ExternalAdapterDiagnostic[];
}

export function compileVueSource(request: ExternalAdapterCompileRequest): ExternalAdapterCompileResult {
  assertVueSource(request.file);
  const output = compileSfc(request.source, request.file, request.mode === 'production');
  return Object.freeze({
    code: output.code,
    loader: output.loader,
    ...(output.map ? { map: output.map } : {}),
    dependencies: Object.freeze(['vue']),
    ...(output.diagnostics.length ? { diagnostics: output.diagnostics } : {})
  });
}

export function transformVueSource(request: ExternalAdapterTransformRequest): ExternalAdapterTransformResult {
  assertVueSource(request.file);
  const output = compileSfc(request.code, request.file, request.mode === 'production');
  return Object.freeze({
    code: output.code,
    ...(output.map ? { map: output.map } : {}),
    ...(output.diagnostics.length ? { diagnostics: output.diagnostics } : {})
  });
}

export function vueSourceMap(request: ExternalAdapterSourceMapRequest): ExternalAdapterSourceMapResult {
  assertVueSource(request.file);
  if (request.previousMap) {
    const parsed = parseSourceMap(request.previousMap);
    if (parsed) return Object.freeze({ map: JSON.stringify(parsed) });
  }
  return Object.freeze({ map: identitySourceMap(request.file, request.generatedCode) });
}

function compileSfc(source: string, file: string, isProd: boolean): VueCompileOutput {
  const parsed = parse(source, { filename: file, sourceMap: true });
  const diagnostics: ExternalAdapterDiagnostic[] = parsed.errors.map((error: unknown) => toDiagnostic(error, file, 'VX_VUE_SFC_PARSE_ERROR'));
  if (parsed.errors.length) {
    return Object.freeze({ code: 'export default {};\n', loader: loaderFor(parsed.descriptor), diagnostics: Object.freeze(diagnostics) });
  }

  const descriptor = parsed.descriptor;
  const id = stableScopeId(file, source);
  const scoped = descriptor.styles.some((style: { scoped?: boolean }) => style.scoped === true);
  let code = '';
  let map: string | undefined;

  try {
    if (descriptor.scriptSetup) {
      const compiled = compileScript(descriptor, {
        id,
        inlineTemplate: descriptor.template !== null,
        isProd,
        templateOptions: { scoped, compilerOptions: {} }
      });
      code = compiled.content;
      map = stringifyMap(compiled.map);
    } else {
      const componentBinding = '__vx_vue_component__';
      if (descriptor.script) {
        code = rewriteDefault(descriptor.script.content, componentBinding, []);
      } else {
        code = `const ${componentBinding} = {};\n`;
      }

      if (descriptor.template) {
        const template = compileTemplate({
          id,
          filename: file,
          source: descriptor.template.content,
          scoped,
          isProd,
          compilerOptions: {}
        });
        for (const error of template.errors ?? []) diagnostics.push(toDiagnostic(error, file, 'VX_VUE_TEMPLATE_COMPILE_ERROR'));
        for (const warning of template.tips ?? []) diagnostics.push(toDiagnostic(warning, file, 'VX_VUE_TEMPLATE_COMPILE_WARNING', 'warning'));
        const renderCode = template.code
          .replace(/\bexport\s+function\s+render\b/u, 'function render')
          .replace(/\bexport\s+const\s+render\b/u, 'const render');
        code += `\n${renderCode}\n${componentBinding}.render = render;\n`;
        map = stringifyMap(template.map);
      }
      if (scoped) code += `${componentBinding}.__scopeId = ${JSON.stringify(`data-v-${id}`)};\n`;
      code += `export default ${componentBinding};\n`;
    }
  } catch (cause) {
    diagnostics.push(toDiagnostic(cause, file, 'VX_VUE_SFC_COMPILE_ERROR'));
    code = 'export default {};\n';
  }

  if (descriptor.customBlocks.length > 0) {
    diagnostics.push(Object.freeze({
      code: 'VX_VUE_CUSTOM_BLOCK_DEFERRED',
      severity: 'info' as const,
      message: `Vue SFC '${file}' contains ${descriptor.customBlocks.length} custom block(s).`,
      suggestion: 'Custom block transforms remain owned by the optional integration Vite tooling until the generic bundler adapter pipeline is activated.'
    }));
  }

  return Object.freeze({
    code,
    loader: loaderFor(descriptor),
    ...(map ? { map } : {}),
    diagnostics: Object.freeze(diagnostics)
  });
}

function loaderFor(descriptor: { script?: { lang?: string } | null; scriptSetup?: { lang?: string } | null }): VueLoader {
  const lang = descriptor.scriptSetup?.lang ?? descriptor.script?.lang ?? 'js';
  if (lang === 'ts' || lang === 'typescript') return 'ts';
  if (lang === 'tsx') return 'tsx';
  if (lang === 'jsx') return 'jsx';
  return 'js';
}

function stringifyMap(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value); } catch { return undefined; }
}

function toDiagnostic(
  input: unknown,
  file: string,
  code: string,
  severity: ExternalAdapterDiagnostic['severity'] = 'error'
): ExternalAdapterDiagnostic {
  const message = input instanceof Error ? input.message : typeof input === 'string' ? input : String(input);
  const location = diagnosticLocation(input, file);
  return Object.freeze({ code, severity, message, ...(location ? { location } : {}) });
}

function diagnosticLocation(input: unknown, file: string): ExternalAdapterDiagnosticLocation | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const record = input as Record<string, unknown>;
  const loc = record['loc'];
  if (!loc || typeof loc !== 'object') return undefined;
  const start = (loc as Record<string, unknown>)['start'];
  if (!start || typeof start !== 'object') return undefined;
  const point = start as Record<string, unknown>;
  const line = point['line'];
  const column = point['column'];
  if (typeof line !== 'number' || typeof column !== 'number') return undefined;
  return Object.freeze({ file, line, column });
}

function stableScopeId(file: string, source: string): string {
  let hash = 2166136261;
  const input = `${file}\0${source}`;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function parseSourceMap(value: string): Readonly<Record<string, unknown>> | undefined {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
    const map = parsed as Record<string, unknown>;
    if (map['version'] !== 3 || typeof map['mappings'] !== 'string' || !Array.isArray(map['sources'])) return undefined;
    return Object.freeze({ ...map });
  } catch {
    return undefined;
  }
}

function identitySourceMap(file: string, code: string): string {
  const lineCount = Math.max(1, code.split(/\r?\n/u).length);
  const mappings = ['AAAA', ...Array.from({ length: lineCount - 1 }, () => 'AACA')].join(';');
  return JSON.stringify({ version: 3, file, sources: [file], sourcesContent: [code], names: [], mappings });
}
