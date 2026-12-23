import ts from 'typescript';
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
import { assertReactSource } from './source-contract.js';

export function compileReactSource(request: ExternalAdapterCompileRequest): ExternalAdapterCompileResult {
  assertReactSource(request.file);
  const output = transpile(request.source, request.file, request.mode);
  return Object.freeze({
    code: output.code,
    loader: 'js' as const,
    ...(output.map ? { map: output.map } : {}),
    dependencies: Object.freeze([request.mode === 'development' ? 'react/jsx-dev-runtime' : 'react/jsx-runtime']),
    ...(output.diagnostics.length ? { diagnostics: output.diagnostics } : {})
  });
}

export function transformReactSource(request: ExternalAdapterTransformRequest): ExternalAdapterTransformResult {
  assertReactSource(request.file);
  const output = transpile(request.code, request.file, request.mode);
  return Object.freeze({
    code: output.code,
    ...(output.map ? { map: output.map } : {}),
    ...(output.diagnostics.length ? { diagnostics: output.diagnostics } : {})
  });
}

export function reactSourceMap(request: ExternalAdapterSourceMapRequest): ExternalAdapterSourceMapResult {
  assertReactSource(request.file);
  if (request.previousMap) {
    const parsed = parseSourceMap(request.previousMap);
    if (parsed) return Object.freeze({ map: JSON.stringify(parsed) });
  }
  return Object.freeze({ map: identitySourceMap(request.file, request.generatedCode) });
}

interface TranspileOutput {
  readonly code: string;
  readonly map?: string;
  readonly diagnostics: readonly ExternalAdapterDiagnostic[];
}

function transpile(source: string, file: string, mode: ExternalAdapterCompileRequest['mode']): TranspileOutput {
  const result = ts.transpileModule(source, {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      jsx: mode === 'development' ? ts.JsxEmit.ReactJSXDev : ts.JsxEmit.ReactJSX,
      jsxImportSource: 'react',
      allowJs: true,
      checkJs: false,
      isolatedModules: true,
      sourceMap: true,
      inlineSources: true,
      removeComments: false,
      newLine: ts.NewLineKind.LineFeed
    }
  });
  const diagnostics = Object.freeze((result.diagnostics ?? []).map(toDiagnostic));
  const code = result.outputText.replace(/\n?\/\/# sourceMappingURL=.*?(?:\r?\n|$)/u, '\n');
  return Object.freeze({
    code,
    ...(result.sourceMapText ? { map: result.sourceMapText } : {}),
    diagnostics
  });
}

function toDiagnostic(input: ts.Diagnostic): ExternalAdapterDiagnostic {
  const severity = input.category === ts.DiagnosticCategory.Error
    ? 'error'
    : input.category === ts.DiagnosticCategory.Warning
      ? 'warning'
      : 'info';
  const location = diagnosticLocation(input);
  return Object.freeze({
    code: `VX_REACT_TS_${input.code}`,
    severity,
    message: ts.flattenDiagnosticMessageText(input.messageText, '\n'),
    ...(location ? { location } : {})
  });
}

function diagnosticLocation(input: ts.Diagnostic): ExternalAdapterDiagnosticLocation | undefined {
  if (!input.file || input.start === undefined) return undefined;
  const point = input.file.getLineAndCharacterOfPosition(input.start);
  return Object.freeze({
    file: input.file.fileName,
    line: point.line + 1,
    column: point.character + 1,
    ...(input.length === undefined ? {} : { length: input.length })
  });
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
  return JSON.stringify({
    version: 3,
    file,
    sources: [file],
    sourcesContent: [code],
    names: [],
    mappings
  });
}
