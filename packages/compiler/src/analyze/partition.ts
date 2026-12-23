import type { ScriptBlockNode, ViewBlockNode, ViewNode, ExpressionNode, StateStatement } from '@vx-foundation/types';
import type { DiagnosticCollector } from './diagnostics.js';
import { collectStatementIdentifiers, type ReactiveGraph, type ReactiveNode } from './graph-builder.js';
import { findForbiddenClientAccess } from './security.js';
import { expandInterpolatedExpression } from '../interpolation.js';
import { collectReferencedIdentifiers } from './expression-identifiers.js';
import { serverModuleNames } from '../components/server-module.js';

interface StatementSource {
  code: string;
  mode: 'expression' | 'body';
}

function getStatementSources(statement: StateStatement): StatementSource[] {
  switch (statement.kind) {
    case 'ConstDeclaration':
    case 'StateDeclaration':
      return [{ code: statement.initializer.text, mode: 'expression' }];
    case 'ModelDeclarationNode':
      return [{ code: statement.defaultValue.text, mode: 'expression' }];
    case 'ContextProvideDeclaration':
      return [{ code: statement.expression.text, mode: 'expression' }];
    case 'ContextInjectDeclaration':
      return statement.fallback ? [{ code: statement.fallback.text, mode: 'expression' }] : [];
    case 'FormDeclaration':
      return statement.options.map((option) => ({ code: option.expression.text, mode: 'expression' as const }));
    case 'DeriveDeclaration':
      return [{ code: statement.expression.text, mode: 'expression' }];
    case 'QueryDeclaration':
      return [
        { code: statement.source.text, mode: 'expression' },
        ...statement.arguments.map((argument) => ({ code: argument.expression.text, mode: 'expression' as const }))
      ];
    case 'ActionDeclaration':
    case 'EffectDeclaration':
    case 'LifecycleDirective':
      return [{ code: statement.body, mode: 'body' }];
    case 'PropDeclaration':
    case 'StoreDeclaration':
    case 'ImportDeclaration':
    case 'OutputDeclaration':
    case 'ContentDeclaration':
    case 'VisualPartDeclaration':
    case 'GenericDeclaration':
    case 'SchemaDeclaration':
    case 'ForwardDeclaration':
    case 'CacheDeclaration':
      return [];
  }
}

export function validatePartitioning(
  scriptBlock: ScriptBlockNode,
  viewBlock: ViewBlockNode | undefined,
  graph: ReactiveGraph,
  diagnostics: DiagnosticCollector
): void {
  const serverDeclarations = new Set<string>();
  const clientDeclarations = new Set<string>();
  const declared: ReadonlySet<string> = new Set(graph.nodes.keys());
  const serverOnly = serverModuleNames(scriptBlock);

  for (const [id, node] of graph.nodes) {
    if (node.statement.side === 'server') serverDeclarations.add(id);
    else clientDeclarations.add(id);

    if (node.statement.side === 'server') continue;
    if (serverOnly.size > 0) {
      const used = [...collectStatementIdentifiers(node.statement)].find((identifier) => serverOnly.has(identifier) && !graph.nodes.has(identifier));
      if (used) {
        diagnostics.error(
          'VX_SERVER_MODULE_CLIENT_USE',
          `Declaration '${id}' uses '${used}', imported from a server module, outside a server declaration.`,
          node.statement.span,
          "A TypeScript or JavaScript module imported by a .vx file never reaches the browser: use it inside a 'server action' or 'server query'."
        );
      }
    }
    if (node.statement.side !== 'client') continue;
    for (const source of getStatementSources(node.statement)) {
      const forbidden = findForbiddenClientAccess(source.code, source.mode, declared);
      if (!forbidden) continue;
      diagnostics.error(
        forbidden.reason === 'environment secret access' ? 'VX_ENV_LEAK' : 'VX_CLIENT_FORBIDDEN_ACCESS',
        `Client declaration '${id}' accesses ${forbidden.expression}, a ${forbidden.reason}.`,
        node.statement.span,
        'Move the operation behind a server action or server query boundary.'
      );
      break;
    }
  }

  for (const [id, node] of graph.nodes) {
    if (clientDeclarations.has(id)) {
      for (const dependency of node.dependencies) {
        if (!serverDeclarations.has(dependency)) continue;
        const target = graph.nodes.get(dependency)?.statement;
        if (target?.kind === 'ActionDeclaration' || target?.kind === 'QueryDeclaration') continue;
        diagnostics.error(
          'VX_CROSS_PARTITION_LEAK',
          `Client declaration '${id}' synchronously references server declaration '${dependency}'.`,
          node.statement.span,
          'Use a server action for writes or a server query for reads.'
        );
      }
    } else if (serverDeclarations.has(id)) {
      if (node.statement.kind === 'ActionDeclaration') reportActionSetupCapture(id, node, graph, serverDeclarations, importedNames(scriptBlock), serverOnly, diagnostics);
      for (const dependency of node.dependencies) {
        if (!clientDeclarations.has(dependency)) continue;
        diagnostics.error(
          'VX_SERVER_CAPTURE_CLIENT_STATE',
          `Server declaration '${id}' captures client declaration '${dependency}'.`,
          node.statement.span,
          'Pass serializable values as action/query inputs or declare server-owned dependencies.'
        );
      }
    }
  }

  if (viewBlock) walkView(viewBlock.children, diagnostics, declared, serverOnly);
}

function importedNames(scriptBlock: ScriptBlockNode): ReadonlySet<string> {
  const names = new Set<string>();
  for (const statement of scriptBlock.statements) {
    if (statement.kind !== 'ImportDeclaration') continue;
    if (statement.defaultImport) names.add(statement.defaultImport);
    for (const specifier of statement.specifiers) names.add(specifier.local);
  }
  return names;
}

/**
 * Server actions are registered once per module and run in their own request, outside the
 * component setup that owns server state, queries and imported module instances. Referencing
 * one of those compiles to a free variable that only fails when the action is invoked.
 */
function reportActionSetupCapture(
  id: string,
  node: ReactiveNode,
  graph: ReactiveGraph,
  serverDeclarations: ReadonlySet<string>,
  imports: ReadonlySet<string>,
  serverOnly: ReadonlySet<string>,
  diagnostics: DiagnosticCollector
): void {
  const captured: string[] = [];
  for (const dependency of node.dependencies) {
    if (serverDeclarations.has(dependency) && graph.nodes.get(dependency)?.statement.kind !== 'ActionDeclaration') captured.push(dependency);
  }
  if (imports.size > 0) {
    for (const identifier of collectStatementIdentifiers(node.statement)) {
      if (imports.has(identifier) && !serverOnly.has(identifier) && !graph.nodes.has(identifier)) captured.push(identifier);
    }
  }
  for (const name of captured) {
    diagnostics.error(
      'VX_SERVER_ACTION_SETUP_CAPTURE',
      `Server action '${id}' references '${name}', which only exists while the component is rendering.`,
      node.statement.span,
      'Server actions run in a separate request: pass the value as an action parameter or read it from a request-independent source.'
    );
  }
}

function walkView(nodes: readonly ViewNode[], diagnostics: DiagnosticCollector, declared: ReadonlySet<string>, serverOnly: ReadonlySet<string> = new Set()): void {
  const withNames = (...names: readonly (string | undefined)[]): ReadonlySet<string> => {
    const added = names.filter((name): name is string => typeof name === 'string' && !declared.has(name));
    return added.length === 0 ? declared : new Set([...declared, ...added]);
  };
  const check = (expression: ExpressionNode, scope: ReadonlySet<string> = declared): void => {
    if (serverOnly.size > 0) {
      const expanded = expandInterpolatedExpression(expression.text);
      const sources = expanded.expressions.length > 0 ? expanded.expressions : [expression.text];
      const used = sources.flatMap((source) => [...collectReferencedIdentifiers(source)]).find((identifier) => serverOnly.has(identifier) && !scope.has(identifier));
      if (used) {
        diagnostics.error(
          'VX_SERVER_MODULE_CLIENT_USE',
          `The view uses '${used}', imported from a server module.`,
          expression.span,
          "A TypeScript or JavaScript module imported by a .vx file never reaches the browser: read the value through a 'server query' or 'server action'."
        );
      }
    }
    // Interpolated strings are lowered to code, so inspect what will actually run.
    const forbidden = findForbiddenClientAccess(expandInterpolatedExpression(expression.text).source, 'expression', scope);
    if (!forbidden) return;
    diagnostics.error(
      forbidden.reason === 'environment secret access' ? 'VX_ENV_LEAK' : 'VX_CLIENT_FORBIDDEN_ACCESS',
      `The view accesses ${forbidden.expression}, a ${forbidden.reason}.`,
      expression.span,
      'View expressions execute in the client partition and cannot contain server secrets or host APIs.'
    );
  };

  for (const node of nodes) {
    if (node.kind === 'Widget') {
      if (node.callArgument) check(node.callArgument);
      for (const property of node.properties) check(property.expression);
      walkView(node.children, diagnostics, declared, serverOnly);
      for (const region of node.contentRegions) walkView(region.children, diagnostics, declared, serverOnly);
    } else if (node.kind === 'IfBlock') {
      for (const branch of node.branches) {
        if (branch.condition) check(branch.condition);
        walkView(branch.children, diagnostics, declared, serverOnly);
      }
      if (node.transition) check(node.transition.expression);
    } else if (node.kind === 'WhenBlock') {
      check(node.expression);
      for (const branch of node.branches) walkView(branch.children, diagnostics, withNames(branch.pattern.binding), serverOnly);
      if (node.fallback) walkView(node.fallback, diagnostics, declared, serverOnly);
      if (node.transition) check(node.transition.expression);
    } else if (node.kind === 'KeyedCollection') {
      check(node.collection);
      const itemScope = withNames(node.itemName, node.indexName);
      check(node.key, itemScope);
      walkView(node.children, diagnostics, itemScope, serverOnly);
      for (const fallback of node.fallbacks) walkView(fallback.children, diagnostics, fallback.branch === 'error' ? withNames(fallback.binding) : declared, serverOnly);
      if (node.transition) check(node.transition.expression);
    }
  }
}
