import { analyze, lower } from '@vx-foundation/compiler/core';
import { parse } from '@vx-foundation/language';
import { compileComponentProject } from '@vx-foundation/compiler/project';
import type { Diagnostic, ViewSourceMapEntry } from '@vx-foundation/types';

export interface ComponentHarness {
  filePath: string;
  diagnostics: Diagnostic[];
  clientCode?: string;
  serverCode?: string;
  sourceMap: ViewSourceMapEntry[];
  assertValid(): void;
  findGeneratedForLine(line: number): ViewSourceMapEntry[];
}

export interface ComponentHarnessOptions {
  /** Project root used to resolve local modules and external-framework ownership. */
  projectRoot?: string;
}

/** Compiles an in-memory component or, when projectRoot is supplied, a project component graph. */
export function createComponentHarness(source: string, filePath = '/virtual/Component.vx', options: ComponentHarnessOptions = {}): ComponentHarness {
  let diagnostics: Diagnostic[];
  let clientCode: string | undefined;
  let serverCode: string | undefined;
  let sourceMap: ViewSourceMapEntry[] = [];

  if (options.projectRoot) {
    const project = compileComponentProject(filePath, { rootDir: options.projectRoot, failFast: true });
    diagnostics = [...project.diagnostics];
    const artifact = project.artifacts.get(project.entryId);
    if (artifact && !diagnostics.some((diagnostic) => diagnostic.severity === 'error')) {
      clientCode = artifact.clientCode;
      serverCode = artifact.serverCode;
      sourceMap = artifact.viewSourceMap;
    }
  } else {
    const parsed = parse(source, filePath);
    const analysis = analyze(parsed.ast);
    diagnostics = [...parsed.diagnostics, ...analysis.diagnostics];
    if (!diagnostics.some((diagnostic) => diagnostic.severity === 'error')) {
      const generated = lower(parsed.ast, analysis.graph, analysis.visual, analysis.data);
      clientCode = generated.clientCode;
      serverCode = generated.serverCode;
      sourceMap = generated.viewSourceMap;
    }
  }

  return {
    filePath, diagnostics,
    ...(clientCode !== undefined ? { clientCode } : {}),
    ...(serverCode !== undefined ? { serverCode } : {}),
    sourceMap,
    assertValid() {
      const errors = diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
      if (errors.length > 0) throw new Error(errors.map((diagnostic) => `[${diagnostic.code}] ${diagnostic.message}`).join('\n'));
    },
    findGeneratedForLine(line: number) {
      return sourceMap.filter((entry) => entry.span.start.line <= line && entry.span.end.line >= line);
    }
  };
}

export async function withBrowserFixture<T>(
  html: string,
  createDocument: (html: string) => Document,
  run: (document: Document) => T | Promise<T>
): Promise<T> {
  const document = createDocument(html);
  return run(document);
}
