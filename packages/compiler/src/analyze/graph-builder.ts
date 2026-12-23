import type { ScriptBlockNode, StateStatement } from '@vx-foundation/types';
import type { DiagnosticCollector } from './diagnostics.js';
import { collectReferencedIdentifiers } from './expression-identifiers.js';

export interface ReactiveNode {
  statement: StateStatement;
  id: string; // Internal unique ID
  dependencies: Set<string>;
}

export interface ReactiveGraph {
  nodes: Map<string, ReactiveNode>;
  /** Topologically sorted list of node IDs */
  order: string[];
}

/**
 * Extracts the relevant code string from a StateStatement to find dependencies.
 */
function getStatementCode(stmt: Exclude<StateStatement, { kind: 'QueryDeclaration' }>): string {
  switch (stmt.kind) {
    case 'ConstDeclaration':
    case 'StateDeclaration':
      return stmt.initializer.text;
    case 'ModelDeclarationNode':
      return stmt.defaultValue.text;
    case 'ContextProvideDeclaration':
      return stmt.expression.text;
    case 'ContextInjectDeclaration':
      return stmt.fallback?.text ?? '';
    case 'DeriveDeclaration':
      return stmt.expression.text;
    case 'FormDeclaration':
      return stmt.options.map((option) => option.expression.text).join(' ');
    case 'ActionDeclaration':
    case 'EffectDeclaration':
    case 'LifecycleDirective':
      return stmt.body;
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
      return ''; // Props and stores are leaves/inputs, they don't depend on other local state directly.
    default:
      return '';
  }
}

function hasBody(statement: StateStatement): boolean {
  return statement.kind === 'ActionDeclaration' ||
    statement.kind === 'EffectDeclaration' || statement.kind === 'LifecycleDirective';
}

export function collectStatementIdentifiers(statement: StateStatement): Set<string> {
  if (statement.kind === 'QueryDeclaration') {
    // Only enabled is a runtime expression. Other policies contain static literals.
    const enabled = statement.policy.find((entry) => entry.name === 'enabled');
    const references = collectReferencedIdentifiers(statement.source.text);
    for (const input of enabled ? [...statement.arguments, enabled] : statement.arguments) {
      for (const identifier of collectReferencedIdentifiers(input.expression.text)) {
        references.add(identifier);
      }
    }
    return references;
  }

  const code = getStatementCode(statement);
  if (!code) return new Set();
  return collectReferencedIdentifiers(code, {
    mode: hasBody(statement) ? 'body' : 'expression',
    parameters: statement.kind === 'ActionDeclaration'
      ? statement.parameters.map((parameter) => parameter.name)
      : []
  });
}

/**
 * Builds a dependency graph from a ScriptBlock and sorts it topologically.
 * Reports errors for cyclical dependencies.
 */
export function buildReactiveGraph(scriptBlock: ScriptBlockNode, diagnostics: DiagnosticCollector): ReactiveGraph {
  const nodes = new Map<string, ReactiveNode>();
  
  // 1. Register all declarations
  let anonymousCounter = 0;
  for (const stmt of scriptBlock.statements) {
    if (
      stmt.kind === 'ImportDeclaration' ||
      stmt.kind === 'OutputDeclaration' ||
      stmt.kind === 'ContentDeclaration' ||
      stmt.kind === 'VisualPartDeclaration' ||
      stmt.kind === 'GenericDeclaration' ||
      stmt.kind === 'SchemaDeclaration' ||
      stmt.kind === 'ForwardDeclaration' ||
      stmt.kind === 'CacheDeclaration'
    ) continue;

    let id = stmt.kind === 'ContextProvideDeclaration' ? `__provide_${stmt.name}` : stmt.name;
    if (!id) {
      if (stmt.kind === 'EffectDeclaration') {
        id = `__effect_${anonymousCounter++}`;
      } else if (stmt.kind === 'LifecycleDirective') {
        id = `__lifecycle_${stmt.name}_${anonymousCounter++}`;
      } else {
        id = `__anonymous_${anonymousCounter++}`;
      }
    }

    nodes.set(id, {
      statement: stmt,
      id,
      dependencies: new Set(),
    });
  }

  // 2. Discover dependencies
  for (const node of nodes.values()) {
    for (const ident of collectStatementIdentifiers(node.statement)) {
      // Actions may recurse. Effect and lifecycle names are labels, not value bindings.
      if (ident === node.id && hasBody(node.statement)) continue;
      if (nodes.has(ident)) node.dependencies.add(ident);
    }
  }

  // 3. Topological Sort with Kahn's algorithm / DFS for cycle detection
  const order: string[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();
  
  function visit(nodeId: string, path: string[]) {
    if (visiting.has(nodeId)) {
      const cyclePath = [...path, nodeId].join(' -> ');
      const node = nodes.get(nodeId)!;
      diagnostics.error(
        'VX_CYCLE_DETECTED',
        `Reactive cycle detected: ${cyclePath}`,
        node.statement.span,
        'Refactor to break the circular dependency. Computed properties and effects must form a Directed Acyclic Graph (DAG).'
      );
      return;
    }
    
    if (visited.has(nodeId)) return;

    visiting.add(nodeId);
    path.push(nodeId);

    const node = nodes.get(nodeId);
    if (node) {
      for (const dep of node.dependencies) {
        visit(dep, path);
      }
    }

    path.pop();
    visiting.delete(nodeId);
    visited.add(nodeId);
    order.push(nodeId); // Push after dependencies are visited
  }

  for (const nodeId of nodes.keys()) {
    if (!visited.has(nodeId)) {
      visit(nodeId, []);
    }
  }

  return {
    nodes,
    order,
  };
}
