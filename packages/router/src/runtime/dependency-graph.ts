import type { RenderDependencyManifest } from '@vx-foundation/types';

export type RenderDependencyNodeKind = 'query' | 'fragment' | 'route' | 'payload';

export interface RenderDependencyNode {
  id: string;
  kind: RenderDependencyNodeKind;
  tags: readonly string[];
  cacheKeys: readonly string[];
}

export interface RenderInvalidationResult {
  nodeIds: readonly string[];
  cacheKeys: readonly string[];
}

interface MutableNode {
  id: string;
  kind: RenderDependencyNodeKind;
  tags: Set<string>;
  cacheKeys: Set<string>;
}

/**
 * Request/build independent dependency index used by the Render Fabric.
 * An edge `consumer -> dependency` means invalidating the dependency also
 * invalidates the consumer and every consumer above it.
 */
export class RenderDependencyGraph {
  static fromManifest(manifest: RenderDependencyManifest): RenderDependencyGraph {
    const graph = new RenderDependencyGraph();
    graph.loadManifest(manifest);
    return graph;
  }

  readonly #nodes = new Map<string, MutableNode>();
  readonly #dependencies = new Map<string, Set<string>>();
  readonly #dependents = new Map<string, Set<string>>();
  readonly #tagIndex = new Map<string, Set<string>>();
  readonly #queryNameIndex = new Map<string, Set<string>>();
  readonly #queryNames = new Map<string, string>();

  /** Loads the compiler-produced component/query graph before request-time nodes are registered. */
  loadManifest(manifest: RenderDependencyManifest): void {
    if (manifest.version !== 1) throw new Error(`Unsupported VX render dependency manifest version '${String(manifest.version)}'.`);

    for (const fragment of manifest.fragments) {
      for (const query of fragment.queryDependencies) {
        if (!this.#nodes.has(query.id)) {
          this.registerNode({ id: query.id, kind: 'query', tags: query.tags, cacheKeys: [] });
        }
        this.#queryNames.set(query.id, query.name);
        add(this.#queryNameIndex, query.name, query.id);
      }
    }
    for (const fragment of manifest.fragments) {
      if (this.#nodes.has(fragment.id)) {
        throw new Error(`Render dependency manifest contains an already registered node '${fragment.id}'.`);
      }
      this.registerNode({
        id: fragment.id,
        kind: 'fragment',
        tags: fragment.cache?.tags ?? [],
        cacheKeys: []
      });
    }
    for (const fragment of manifest.fragments) {
      for (const query of fragment.queryDependencies) this.addDependency(fragment.id, query.id);
      for (const dependency of fragment.componentDependencies) this.addDependency(fragment.id, dependency);
    }
  }

  registerNode(node: RenderDependencyNode): void {
    const existing = this.#nodes.get(node.id);
    if (existing) this.#removeTagIndexes(existing);
    const normalized: MutableNode = {
      id: node.id,
      kind: node.kind,
      tags: new Set(clean(node.tags)),
      cacheKeys: new Set(clean(node.cacheKeys))
    };
    this.#nodes.set(node.id, normalized);
    for (const tag of normalized.tags) add(this.#tagIndex, tag, node.id);
  }

  hasDependency(consumerId: string, dependencyId: string): boolean {
    return this.#dependencies.get(consumerId)?.has(dependencyId) ?? false;
  }

  addDependency(consumerId: string, dependencyId: string): void {
    if (consumerId === dependencyId) throw new Error(`Render dependency '${consumerId}' cannot depend on itself.`);
    this.#requireNode(consumerId);
    this.#requireNode(dependencyId);
    if (this.#wouldCreateCycle(consumerId, dependencyId)) {
      throw new Error(`Render dependency '${consumerId}' -> '${dependencyId}' would create a cycle.`);
    }
    add(this.#dependencies, consumerId, dependencyId);
    add(this.#dependents, dependencyId, consumerId);
  }

  getNode(id: string): RenderDependencyNode | undefined {
    const node = this.#nodes.get(id);
    return node ? freezeNode(node) : undefined;
  }

  removeNode(id: string): boolean {
    const node = this.#nodes.get(id);
    if (!node) return false;
    this.#removeTagIndexes(node);
    for (const dependency of this.#dependencies.get(id) ?? []) this.#dependents.get(dependency)?.delete(id);
    for (const dependent of this.#dependents.get(id) ?? []) this.#dependencies.get(dependent)?.delete(id);
    this.#dependencies.delete(id);
    this.#dependents.delete(id);
    const queryName = this.#queryNames.get(id);
    if (queryName) {
      this.#queryNames.delete(id);
      const ids = this.#queryNameIndex.get(queryName);
      ids?.delete(id);
      if (ids?.size === 0) this.#queryNameIndex.delete(queryName);
    }
    this.#nodes.delete(id);
    return true;
  }

  clear(): void {
    this.#nodes.clear();
    this.#dependencies.clear();
    this.#dependents.clear();
    this.#tagIndex.clear();
    this.#queryNameIndex.clear();
    this.#queryNames.clear();
  }

  invalidateTags(tags: readonly string[]): RenderInvalidationResult {
    const roots = new Set<string>();
    for (const tag of clean(tags)) for (const id of this.#tagIndex.get(tag) ?? []) roots.add(id);
    return this.invalidateNodes([...roots]);
  }

  invalidateQueryNames(names: readonly string[]): RenderInvalidationResult {
    const roots = new Set<string>();
    for (const name of clean(names)) for (const id of this.#queryNameIndex.get(name) ?? []) roots.add(id);
    return this.invalidateNodes([...roots]);
  }

  invalidateNodes(nodeIds: readonly string[]): RenderInvalidationResult {
    const invalidated = new Set<string>();
    const queue = [...nodeIds];
    while (queue.length > 0) {
      const id = queue.shift()!;
      if (invalidated.has(id) || !this.#nodes.has(id)) continue;
      invalidated.add(id);
      for (const dependent of this.#dependents.get(id) ?? []) queue.push(dependent);
    }
    const cacheKeys = new Set<string>();
    for (const id of invalidated) for (const key of this.#nodes.get(id)?.cacheKeys ?? []) cacheKeys.add(key);
    return Object.freeze({
      nodeIds: Object.freeze([...invalidated].sort()),
      cacheKeys: Object.freeze([...cacheKeys].sort())
    });
  }

  snapshot(): readonly RenderDependencyNode[] {
    return Object.freeze([...this.#nodes.values()].map(freezeNode).sort((left, right) => left.id.localeCompare(right.id)));
  }

  #requireNode(id: string): void {
    if (!this.#nodes.has(id)) throw new Error(`Unknown render dependency node '${id}'.`);
  }

  #wouldCreateCycle(consumerId: string, dependencyId: string): boolean {
    const queue = [dependencyId];
    const visited = new Set<string>();
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current === consumerId) return true;
      if (visited.has(current)) continue;
      visited.add(current);
      for (const dependency of this.#dependencies.get(current) ?? []) queue.push(dependency);
    }
    return false;
  }

  #removeTagIndexes(node: MutableNode): void {
    for (const tag of node.tags) {
      const ids = this.#tagIndex.get(tag);
      if (!ids) continue;
      ids.delete(node.id);
      if (ids.size === 0) this.#tagIndex.delete(tag);
    }
  }
}

function freezeNode(node: MutableNode): RenderDependencyNode {
  return Object.freeze({
    id: node.id,
    kind: node.kind,
    tags: Object.freeze([...node.tags].sort()),
    cacheKeys: Object.freeze([...node.cacheKeys].sort())
  });
}

function clean(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function add(index: Map<string, Set<string>>, key: string, value: string): void {
  const values = index.get(key) ?? new Set<string>();
  values.add(value);
  index.set(key, values);
}
