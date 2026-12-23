import { compile } from 'svelte/compiler';
import type {
  ExternalAdapterCompileRequest, ExternalAdapterCompileResult, ExternalAdapterDiagnostic,
  ExternalAdapterSourceMapRequest, ExternalAdapterSourceMapResult, ExternalAdapterTransformRequest, ExternalAdapterTransformResult
} from '@vx-foundation/interop/adapter';
import { assertSvelteSource } from './source-contract.js';

export function compileSvelteSource(request: ExternalAdapterCompileRequest): ExternalAdapterCompileResult {
  assertSvelteSource(request.file);
  const output = compileSvelte(request.source, request.file, request.mode === 'production', request.target === 'server' ? 'server' : 'client');
  return Object.freeze({ code: output.code, loader: 'js', ...(output.map ? { map: output.map } : {}), dependencies: Object.freeze(['svelte']), ...(output.diagnostics.length ? { diagnostics: output.diagnostics } : {}) });
}
export function transformSvelteSource(request: ExternalAdapterTransformRequest): ExternalAdapterTransformResult {
  assertSvelteSource(request.file);
  const output = compileSvelte(request.code, request.file, request.mode === 'production', request.target === 'server' ? 'server' : 'client');
  return Object.freeze({ code: output.code, ...(output.map ? { map: output.map } : {}), ...(output.diagnostics.length ? { diagnostics: output.diagnostics } : {}) });
}
export function svelteSourceMap(request: ExternalAdapterSourceMapRequest): ExternalAdapterSourceMapResult {
  assertSvelteSource(request.file);
  if (request.previousMap) { const parsed = parseSourceMap(request.previousMap); if (parsed) return Object.freeze({ map: JSON.stringify(parsed) }); }
  return Object.freeze({ map: identitySourceMap(request.file, request.generatedCode) });
}
function compileSvelte(source: string, file: string, isProd: boolean, target: 'client' | 'server'): { code: string; map?: string; diagnostics: readonly ExternalAdapterDiagnostic[] } {
  try {
    const result = compile(source, { filename: file, generate: target, css: 'injected', dev: !isProd });
    const diagnostics = Object.freeze((result.warnings ?? []).map((warning) => Object.freeze({
      code: `VX_SVELTE_${String(warning.code ?? 'COMPILER_WARNING').toUpperCase()}`, severity: 'warning' as const,
      message: warning.message, ...(warning.start ? { location: Object.freeze({ file, line: warning.start.line, column: warning.start.column }) } : {})
    })));
    const map = stringifyMap(result.js.map);
    return Object.freeze({ code: result.js.code, ...(map ? { map } : {}), diagnostics });
  } catch (cause) {
    const record = cause && typeof cause === 'object' ? cause as Record<string, unknown> : undefined;
    const start = record?.['start'] as Record<string, unknown> | undefined;
    const diagnostic = Object.freeze({
      code: 'VX_SVELTE_COMPILE_ERROR', severity: 'error' as const,
      message: cause instanceof Error ? cause.message : String(cause),
      ...(start && typeof start['line'] === 'number' && typeof start['column'] === 'number' ? { location: Object.freeze({ file, line: start['line'], column: start['column'] }) } : {})
    });
    return Object.freeze({ code: 'export default undefined;\n', diagnostics: Object.freeze([diagnostic]) });
  }
}
function stringifyMap(value: unknown): string | undefined { if (!value) return undefined; if (typeof value === 'string') return value; try { return JSON.stringify(value); } catch { return undefined; } }
function parseSourceMap(value: string): Readonly<Record<string, unknown>> | undefined { try { const parsed: unknown = JSON.parse(value); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined; const map = parsed as Record<string, unknown>; if (map['version'] !== 3 || typeof map['mappings'] !== 'string' || !Array.isArray(map['sources'])) return undefined; return Object.freeze({ ...map }); } catch { return undefined; } }
function identitySourceMap(file: string, code: string): string { const lineCount = Math.max(1, code.split(/\r?\n/u).length); const mappings = ['AAAA', ...Array.from({ length: lineCount - 1 }, () => 'AACA')].join(';'); return JSON.stringify({ version: 3, file, sources: [file], sourcesContent: [code], names: [], mappings }); }
