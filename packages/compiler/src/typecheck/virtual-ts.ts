import { normalizeControlFlow } from '../javascript-control.js';
import type { ScriptBlockNode, MetaBlockNode, ModelDeclaration, SourceSpan, ComponentContract } from '@vx-foundation/types';
import { generateContractDTS } from './contract-dts.js';
import { primitiveTypeDeclarations } from './primitive-types.js';

export interface VirtualSpanMapping {
  virtualStart: number;
  virtualEnd: number;
  originalSpan: SourceSpan;
}

export interface VirtualTSOutput {
  code: string;
  filePath: string;
  mappings: VirtualSpanMapping[];
  /** Additional virtual .d.ts files generated for imported VX modules */
  dependencies: Map<string, string>;
}


const SEO_METADATA_TYPE_DECLARATIONS = [
  'interface __VX_SEOAlternateLanguage { language: string; href: string; }',
  'interface __VX_SEOOpenGraphMetadata { title?: string; description?: string; type?: string; url?: string; siteName?: string; locale?: string; images?: readonly string[]; }',
  "interface __VX_SEOTwitterMetadata { card?: 'summary' | 'summary_large_image' | 'app' | 'player'; site?: string; creator?: string; title?: string; description?: string; images?: readonly string[]; }",
  'interface __VX_SEOMetadata {',
  '  title?: string;',
  '  titleTemplate?: string;',
  '  description?: string;',
  '  language?: string;',
  '  robots?: string;',
  '  canonical?: string;',
  '  image?: string;',
  '  alternates?: readonly __VX_SEOAlternateLanguage[];',
  '  openGraph?: __VX_SEOOpenGraphMetadata;',
  '  twitter?: __VX_SEOTwitterMetadata;',
  '  structuredData?: Readonly<Record<string, unknown>> | readonly Readonly<Record<string, unknown>>[];',
  '  custom?: Readonly<Record<string, string>>;',
  '  index?: boolean;',
  '  type?: string;',
  '  siteName?: string;',
  '  locale?: string;',
  "  twitterCard?: __VX_SEOTwitterMetadata['card'];",
  '}'
] as const;

function normalizeExpr(text: string): string {
  if (text.trim() === 'none') return 'null';
  return text;
}

function normalizeType(text?: string): string {
  const trimmed = text?.trim();
  if (!trimmed) return 'any';
  return trimmed;
}

/**
 * Transforms a VX #script block AST into a virtual TypeScript source string
 * and builds a location map for tracing TS diagnostics back to the .vx file.
 * 
 * @param script - The script block to transform
 * @param filePath - The original .vx file path
 * @param importedContracts - Optional map of imported VX module contracts for type generation
 */
export function generateVirtualTS(
  script: ScriptBlockNode | undefined,
  filePath: string,
  importedContracts?: Map<string, ComponentContract>,
  meta?: MetaBlockNode,
  models: readonly ModelDeclaration[] = []
): VirtualTSOutput {
  const mappings: VirtualSpanMapping[] = [];
  const lines: string[] = [];
  const dependencies = new Map<string, string>();
  let currentOffset = 0;

  function append(text: string, originalSpan?: SourceSpan): void {
    const start = currentOffset;
    lines.push(text);
    currentOffset += text.length + 1; // +1 for \n
    if (originalSpan) {
      mappings.push({
        virtualStart: start,
        virtualEnd: currentOffset - 1,
        originalSpan
      });
    }
  }

  append('// Auto-generated virtual TS module for VX #script analysis');
  append('export {};');
  for (const declaration of primitiveTypeDeclarations) append(declaration);
  append('declare const $event: Event, none: null;');
  append('declare function emit(name: string, ...args: any[]): void;');
  append('declare const $action: any, $stream: any;');
  append('declare const optimistic: (...args: any[]) => any, progress: (...args: any[]) => void, refresh: (...args: any[]) => any;');
  append('declare const invalidate: (...args: any[]) => any, invalidateTags: (...args: any[]) => any, invalidatePath: (...args: any[]) => any, revalidatePath: (...args: any[]) => any;');
  for (const model of models) {
    append(`interface ${model.name} {`);
    for (const field of model.fields) append(`${field.name}: ${field.typeAnnotation.text};`, field.span);
    append('}');
  }

  if (!script && !meta) {
    return { code: lines.join('\n'), filePath, mappings, dependencies };
  }

  let effectCount = 0;

  for (const statement of script?.statements ?? []) {
    switch (statement.kind) {
      case 'ImportDeclaration': {
        const specs = statement.specifiers
          .map((s) => (s.imported === s.local ? s.imported : `${s.imported} as ${s.local}`))
          .join(', ');
        const def = statement.defaultImport ? `${statement.defaultImport}${specs ? ', ' : ''}` : '';
        const clause = def || specs ? `${def}${specs ? `{ ${specs} }` : ''} from ` : '';
        
        // External framework sources are compiler-recognized island handles. Their
        // native toolchains own the source file, so the VX virtual TS program
        // models only the imported handle instead of compiling that source.
        if (importedContracts?.get(statement.source)?.kind === 'interop') {
          if (statement.defaultImport) append(`declare const ${statement.defaultImport}: any;`, statement.span);
          break;
        // Check if this is a VX module import
        } else if (importedContracts?.has(statement.source)) {
          // Generate .d.ts for the imported VX module
          const contract = importedContracts.get(statement.source)!;
          const dtsPath = `${statement.source}.d.ts`;
          const dtsContent = generateContractDTS(contract);
          dependencies.set(dtsPath, dtsContent);
          
        }
        append(`import ${clause}${JSON.stringify(statement.source)};`, statement.span);
        break;
      }
      case 'PropDeclaration': {
        const typeStr = normalizeType(statement.typeAnnotation.text);
        append(`export declare const ${statement.name}: ${typeStr};`, statement.span);
        if (statement.defaultValue) {
          append(`const __check_prop_${statement.name}: ${typeStr} = (${normalizeExpr(statement.defaultValue.text)});`, statement.defaultValue.span);
        }
        break;
      }
      case 'ConstDeclaration': {
        const typeStr = normalizeType(statement.typeAnnotation.text);
        append(`export declare const ${statement.name}: ${typeStr};`, statement.span);
        if (statement.initializer) {
          append(`const __check_const_${statement.name}: ${typeStr} = (${normalizeExpr(statement.initializer.text)});`, statement.initializer.span);
        }
        break;
      }
      case 'StateDeclaration': {
        const typeStr = normalizeType(statement.typeAnnotation.text);
        append(`export declare let ${statement.name}: ${typeStr};`, statement.span);
        if (statement.initializer) {
          append(`const __check_state_${statement.name}: ${typeStr} = (${normalizeExpr(statement.initializer.text)});`, statement.initializer.span);
        }
        break;
      }
      case 'DeriveDeclaration': {
        const typeStr = normalizeType(statement.typeAnnotation.text);
        append(`export declare const ${statement.name}: ${typeStr};`, statement.span);
        if (statement.expression) {
          append(`const __check_derive_${statement.name}: ${typeStr} = (${normalizeExpr(statement.expression.text)});`, statement.expression.span);
        }
        break;
      }
      case 'ActionDeclaration': {
        const params = statement.parameters
          .map((p) => `${p.name}${p.optional ? '?' : ''}: ${normalizeType(p.typeAnnotation?.text)}`)
          .join(', ');
        const retType = normalizeType(statement.returnType?.text);
        if (statement.streaming) {
          const chunkType = retType !== 'any' ? retType : 'unknown';
          append(
            `export declare const ${statement.name}: ((${params}) => Promise<unknown> & AsyncIterable<${chunkType}>) & { readonly status: 'idle' | 'streaming' | 'completed' | 'error' | 'aborted'; readonly streaming: boolean; readonly running: boolean; readonly chunks: readonly (${chunkType})[]; readonly latest: (${chunkType}) | undefined; readonly data: unknown; readonly error: Error | undefined; abort(reason?: unknown): void; cancel(reason?: unknown): void; reset(): void; };`,
            statement.span
          );
          append(
            `async function __vx_stream_${statement.name}(emit: (chunk: ${chunkType}) => void, emitChunk: (chunk: ${chunkType}) => void, ${params}): Promise<void> {\n${normalizeControlFlow(statement.body)}\n}`,
            statement.span
          );
          break;
        }
        // Without a declared return type the body decides it; annotating `void` would reject every `return value`.
        const ret = retType !== 'any' ? `: Promise<${retType}>` : '';
        append(`export async function ${statement.name}(${params})${ret} {\n${normalizeControlFlow(statement.body)}\n}`, statement.span);
        break;
      }
      case 'EffectDeclaration': {
        effectCount += 1;
        append(`function __vx_effect_${effectCount}($effect: any) {\n${normalizeControlFlow(statement.body)}\n}`, statement.span);
        break;
      }
      case 'QueryDeclaration':
      case 'StoreDeclaration':
      case 'FormDeclaration':
      case 'ContextInjectDeclaration':
      case 'ContextProvideDeclaration': {
        if (statement.name) {
          append(`export declare const ${statement.name}: any;`, statement.span);
        }
        break;
      }
      case 'SchemaDeclaration':
        append(`type ${statement.name} = { ${statement.fields.map((field) => `${field.name}${field.optional ? '?' : ''}: ${field.typeAnnotation.text}`).join('; ')} };`, statement.span);
        append(`export declare const ${statement.name}: any;`, statement.span);
        break;
      case 'ModelDeclarationNode':
        append(`export declare let ${statement.name}: ${statement.typeAnnotation.text};`, statement.span);
        break;
      case 'GenericDeclaration':
        append(`type ${statement.name} = ${statement.constraint?.text ?? 'any'};`, statement.span);
        break;
      default:
        break;
    }
  }

  if (meta?.entries.length) {
    for (const declaration of SEO_METADATA_TYPE_DECLARATIONS) append(declaration);
  }
  for (const entry of meta?.entries ?? []) {
    append(`const __vx_meta_${entry.name}: __VX_SEOMetadata[${JSON.stringify(entry.name)}] = (${normalizeExpr(entry.expression.text)});`, entry.expression.span);
  }

  return {
    code: lines.join('\n'),
    filePath,
    mappings,
    dependencies
  };
}
