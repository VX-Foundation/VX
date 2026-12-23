import ts from 'typescript';
import { isShadowed, withNodeScope, type ScopeStack } from '../javascript-scopes.js';

export interface IdentifierAnalysisOptions {
  mode?: 'expression' | 'body';
  parameters?: readonly string[];
}

/** Collects free value identifiers from a VX expression or action/effect body. */
export function collectReferencedIdentifiers(
  code: string,
  options: IdentifierAnalysisOptions = {}
): Set<string> {
  const mode = options.mode ?? 'expression';
  const parameters = options.parameters ?? [];
  const wrapped =
    mode === 'body'
      ? `function __vx(${parameters.join(', ')}) {\n${code}\n}`
      : `const __vx = (${code});`;

  const source = ts.createSourceFile('vx-expression.ts', wrapped, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const references = new Set<string>();
  const scopes: Array<Set<string>> = [new Set(['__vx', ...parameters])];

  const declare = (name: ts.BindingName): void => {
    if (ts.isIdentifier(name)) {
      scopes[scopes.length - 1]!.add(name.text);
      return;
    }
    for (const element of name.elements) {
      if (!ts.isOmittedExpression(element)) declare(element.name);
    }
  };

  const isDeclared = (name: string): boolean => {
    for (let index = scopes.length - 1; index >= 0; index -= 1) {
      if (scopes[index]!.has(name)) return true;
    }
    return false;
  };

  const isReferenceIdentifier = (node: ts.Identifier): boolean => {
    const parent = node.parent;

    if (
      (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
      (ts.isPropertyAssignment(parent) && parent.name === node) ||
      (ts.isMethodDeclaration(parent) && parent.name === node) ||
      (ts.isPropertyDeclaration(parent) && parent.name === node) ||
      (ts.isPropertySignature(parent) && parent.name === node) ||
      (ts.isBindingElement(parent) && parent.name === node) ||
      (ts.isVariableDeclaration(parent) && parent.name === node) ||
      (ts.isParameter(parent) && parent.name === node) ||
      (ts.isFunctionDeclaration(parent) && parent.name === node) ||
      (ts.isFunctionExpression(parent) && parent.name === node) ||
      (ts.isClassDeclaration(parent) && parent.name === node) ||
      (ts.isInterfaceDeclaration(parent) && parent.name === node) ||
      (ts.isTypeAliasDeclaration(parent) && parent.name === node) ||
      (ts.isTypeReferenceNode(parent)) ||
      (ts.isQualifiedName(parent)) ||
      (ts.isImportSpecifier(parent)) ||
      (ts.isImportClause(parent)) ||
      (ts.isNamespaceImport(parent)) ||
      (ts.isLabeledStatement(parent) && parent.label === node) ||
      (ts.isBreakOrContinueStatement(parent) && parent.label === node)
    ) {
      return false;
    }

    return true;
  };

  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node)) {
      declare(node.name);
      if (node.initializer) visit(node.initializer);
      return;
    }

    if (ts.isFunctionLike(node)) {
      const scope = new Set<string>();
      if ('name' in node && node.name && ts.isIdentifier(node.name)) scope.add(node.name.text);
      for (const parameter of node.parameters) {
        if (ts.isIdentifier(parameter.name)) scope.add(parameter.name.text);
        else {
          const collect = (name: ts.BindingName): void => {
            if (ts.isIdentifier(name)) scope.add(name.text);
            else for (const element of name.elements) if (!ts.isOmittedExpression(element)) collect(element.name);
          };
          collect(parameter.name);
        }
      }
      scopes.push(scope);
      if ('body' in node && node.body) visit(node.body);
      scopes.pop();
      return;
    }

    if (ts.isBlock(node) || ts.isCatchClause(node)) {
      scopes.push(new Set());
      if (ts.isCatchClause(node) && node.variableDeclaration) declare(node.variableDeclaration.name);
      ts.forEachChild(node, visit);
      scopes.pop();
      return;
    }

    if (ts.isIdentifier(node) && isReferenceIdentifier(node) && !isDeclared(node.text)) {
      references.add(node.text);
    }

    ts.forEachChild(node, visit);
  };

  visit(source);
  return references;
}

const MUTATING_METHODS = new Set([
  'copyWithin', 'fill', 'pop', 'push', 'reverse', 'shift', 'sort', 'splice', 'unshift',
  'add', 'clear', 'delete', 'set'
]);

function unwrap(expression: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression) ||
    ts.isNonNullExpression(expression) || ts.isTypeAssertionExpression(expression) ||
    ts.isSatisfiesExpression(expression)) {
    expression = expression.expression;
  }
  return expression;
}

function rootIdentifier(expression: ts.Expression): ts.Identifier | undefined {
  let current = unwrap(expression);
  while (ts.isPropertyAccessExpression(current) || ts.isElementAccessExpression(current)) {
    current = unwrap(current.expression);
  }
  return ts.isIdentifier(current) ? current : undefined;
}

function mutatingMethodRoot(node: ts.CallExpression): ts.Identifier | undefined {
  const callee = unwrap(node.expression);
  if (ts.isPropertyAccessExpression(callee) && MUTATING_METHODS.has(callee.name.text)) {
    return rootIdentifier(callee.expression);
  }
  if (ts.isElementAccessExpression(callee) && ts.isStringLiteralLike(callee.argumentExpression) &&
    MUTATING_METHODS.has(callee.argumentExpression.text)) {
    return rootIdentifier(callee.expression);
  }
  return undefined;
}

/** Collects free root identifiers mutated by assignments, updates, deletes, or known mutating methods. */
export function collectMutatedIdentifiers(code: string, parameters: readonly string[] = []): Set<string> {
  const source = ts.createSourceFile(
    'vx-body.ts',
    `function __vx(${parameters.join(', ')}) {\n${code}\n}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const mutations = new Set<string>();
  const scopes: Array<Set<string>> = [new Set(['__vx', ...parameters])];

  const declare = (name: ts.BindingName, scope = scopes[scopes.length - 1]!): void => {
    if (ts.isIdentifier(name)) {
      scope.add(name.text);
      return;
    }
    for (const element of name.elements) {
      if (!ts.isOmittedExpression(element)) declare(element.name, scope);
    }
  };

  const isLocal = (name: string): boolean => {
    for (let index = scopes.length - 1; index >= 0; index -= 1) {
      if (scopes[index]!.has(name)) return true;
    }
    return false;
  };

  const record = (expression: ts.Expression): void => {
    const target = unwrap(expression);
    // Destructuring writes every bound target: `[a, b] = [b, a]`, `({ count, total: sum = 0 } = next)`.
    if (ts.isArrayLiteralExpression(target)) {
      for (const element of target.elements) {
        if (!ts.isOmittedExpression(element)) record(ts.isSpreadElement(element) ? element.expression : element);
      }
      return;
    }
    if (ts.isObjectLiteralExpression(target)) {
      for (const property of target.properties) {
        if (ts.isShorthandPropertyAssignment(property)) record(property.name);
        else if (ts.isPropertyAssignment(property)) record(property.initializer);
        else if (ts.isSpreadAssignment(property)) record(property.expression);
      }
      return;
    }
    if (ts.isBinaryExpression(target) && target.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      record(target.left);
      return;
    }
    const root = rootIdentifier(expression);
    if (root && !isLocal(root.text)) mutations.add(root.text);
  };

  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node)) {
      declare(node.name);
      if (node.initializer) visit(node.initializer);
      return;
    }

    if (ts.isFunctionLike(node)) {
      const scope = new Set<string>();
      if ('name' in node && node.name && ts.isIdentifier(node.name)) scope.add(node.name.text);
      for (const parameter of node.parameters) declare(parameter.name, scope);
      scopes.push(scope);
      if ('body' in node && node.body) visit(node.body);
      scopes.pop();
      return;
    }

    if (ts.isBlock(node) || ts.isCatchClause(node)) {
      scopes.push(new Set());
      if (ts.isCatchClause(node) && node.variableDeclaration) declare(node.variableDeclaration.name);
      ts.forEachChild(node, visit);
      scopes.pop();
      return;
    }

    if (ts.isBinaryExpression(node) && isAssignmentOperator(node.operatorToken.kind)) {
      record(node.left);
    } else if (
      (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken)
    ) {
      record(node.operand);
    } else if (ts.isDeleteExpression(node)) {
      record(node.expression);
    } else if ((ts.isForOfStatement(node) || ts.isForInStatement(node)) && !ts.isVariableDeclarationList(node.initializer)) {
      record(node.initializer);
    } else if (ts.isCallExpression(node)) {
      const root = mutatingMethodRoot(node);
      if (root && !isLocal(root.text)) mutations.add(root.text);
    }

    ts.forEachChild(node, visit);
  };

  visit(source);
  return mutations;
}

export function expressionContainsMutationOrAwait(code: string): boolean {
  const source = ts.createSourceFile(
    'vx-pure-expression.ts',
    `const __vx = (${code});`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const visit = (node: ts.Node, scopes: ScopeStack): boolean | undefined => {
    if (
      ts.isAwaitExpression(node) ||
      (ts.isBinaryExpression(node) && isAssignmentOperator(node.operatorToken.kind)) ||
      ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
        (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken)) ||
      ts.isDeleteExpression(node)
    ) {
      return true;
    }
    if (ts.isCallExpression(node)) {
      const root = mutatingMethodRoot(node);
      if (root && !isShadowed(root.text, scopes)) return true;
    }
    const nested = withNodeScope(node, scopes);
    return ts.forEachChild(node, (child) => visit(child, nested));
  };

  return visit(source, []) === true;
}

function isAssignmentOperator(kind: ts.SyntaxKind): boolean {
  return kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;
}
