// Development only: what a hot update keeps and what it replaces.
//
// Components compiled for the dev server report each instance here, with its place in the tree
// of components and its `state` cells. That serves two kinds of update:
//
// - a component file was saved: only the instances of that component are created again, where
//   they are, and they and the components inside them take their state back
//   (`replaceHotComponent`). The rest of the page is not touched;
//   A page or a layout is replaced the same way when the router that created it asked to be told
//   (`options.replaced`);
// - that could not be done (the new code failed, or the instance was mounted by other means), so
//   the application is mounted again: every instance takes its state back (`captureHotState` /
//   `restoreHotState`). The application entry does that when `takeHotRemountRequest` says a save
//   asked for it.
//
// State is matched by position in the tree, never by a global order, so a component that was not
// touched is never given the state of another one.

import { replaceOutputRange, trackOutputNodes } from './structural.js';

interface StateCell { value: unknown }

/** `name → [state, signature]`; the signature is the declared type and initial value, as written. */
export type HotStateCells = Record<string, readonly [StateCell, string]>;

interface LiveNode { readonly component: string; parent: LiveNode; readonly cells: HotStateCells; readonly children: LiveNode[] }

interface SavedNode {
  readonly component: string;
  readonly values: Record<string, { readonly value: unknown; readonly signature: string }>;
  readonly children: readonly SavedNode[];
}

/** The state of the whole application, as a tree. */
export type HotStateSnapshot = SavedNode;

const ROOT: LiveNode = { component: '', parent: undefined as unknown as LiveNode, cells: {}, children: [] };
const owners = new WeakMap<object, LiveNode>();
/** How many instances of each component are alive, however they were created. */
const alive = new Map<string, number>();
/** While restoring: the saved counterpart of a live node, whose saved children its new children consume. */
const counterparts = new Map<LiveNode, { readonly saved: SavedNode; readonly taken: Set<SavedNode> }>();
/** While one instance is replaced: where its saved state goes, and the node that took it. */
let replacement: { readonly parent: LiveNode; readonly saved: SavedNode; readonly index: number; node?: LiveNode } | undefined;
const release = (): void => undefined;

function take(node: LiveNode, saved: SavedNode): void {
  for (const [name, [cell, signature]] of Object.entries(node.cells)) {
    const entry = saved.values[name];
    // A state whose declaration was edited keeps its new initial value.
    if (entry && entry.signature === signature) cell.value = entry.value;
  }
  counterparts.set(node, { saved, taken: new Set() });
}

/**
 * Called by a component compiled for the dev server, once per instance, when its states exist.
 * `scope` identifies the instance and `parentScope` the component it was created in.
 * Returns the function that forgets the instance when it is disposed.
 */
export function trackHotState(component: string, scope: object, parentScope: object | null, cells: HotStateCells): () => void {
  if (typeof window === 'undefined') return release;
  // From the first component on, lists and conditions record what a replacement will have to tell them.
  trackOutputNodes();
  const parent = (parentScope ? owners.get(parentScope) : undefined) ?? ROOT;
  const node: LiveNode = { component, parent, cells, children: [] };
  owners.set(scope, node);
  alive.set(component, (alive.get(component) ?? 0) + 1);
  if (replacement && !replacement.node && replacement.parent === parent && replacement.saved.component === component) {
    // The instance that takes the place of the replaced one goes where that one was.
    parent.children.splice(Math.min(replacement.index, parent.children.length), 0, node);
    replacement.node = node;
    take(node, replacement.saved);
  } else {
    parent.children.push(node);
    const restoring = counterparts.get(parent);
    const saved = restoring?.saved.children.find((child) => child.component === component && !restoring.taken.has(child));
    if (restoring && saved) {
      restoring.taken.add(saved);
      take(node, saved);
    }
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    alive.set(component, (alive.get(component) ?? 1) - 1);
    const index = node.parent.children.indexOf(node);
    if (index >= 0) node.parent.children.splice(index, 1);
    counterparts.delete(node);
  };
}

function save(node: LiveNode): SavedNode {
  const values: SavedNode['values'] = {};
  for (const [name, [cell, signature]] of Object.entries(node.cells)) values[name] = { value: cell.value, signature };
  return { component: node.component, values, children: node.children.map(save) };
}

/** Reads the state of every mounted instance. Call it before the application is disposed. */
export function captureHotState(): HotStateSnapshot {
  return save(ROOT);
}

/**
 * Makes the instances created from now on take their state from `snapshot`. Call the returned
 * function once the application is mounted again: instances created later start from their
 * initial values, as usual.
 */
export function restoreHotState(snapshot: HotStateSnapshot | undefined): () => void {
  if (!snapshot) return release;
  counterparts.set(ROOT, { saved: snapshot, taken: new Set() });
  return () => { counterparts.clear(); };
}

// ---- Replacing the instances of one component ----

interface ComponentInstance {
  readonly node: Node;
  readonly ctx: { readonly __vxComponentScope: object };
  readonly handle: unknown;
  /** The comments that open and close the instance's range in the document. */
  readonly start: Comment;
  readonly end: Comment;
  mount(): void;
  dispose(): void;
}

interface HotOptions {
  readonly parentScope?: object | null;
  /**
   * Given by an owner that is not a component (the router): it is told the nodes that took the
   * place of the instance, and by giving it accepts that the instance is replaced where it is.
   */
  readonly replaced?: (nodes: readonly Node[]) => void;
}
type HotArguments = readonly [props?: unknown, runtime?: unknown, outputs?: unknown, content?: unknown, parts?: unknown, options?: HotOptions];
type HotFactory = (...args: HotArguments) => ComponentInstance;

interface HotInstance { readonly args: HotArguments; current: ComponentInstance; mounted: boolean; disposed: boolean }

const factories = new Map<string, HotFactory>();
const instances = new Map<string, Set<HotInstance>>();

/** A replacement is created from new nodes: the server markup was consumed by the first instance. */
function withoutHydration(runtime: unknown): unknown {
  if (!runtime || typeof runtime !== 'object' || !('hydration' in runtime)) return runtime;
  const { hydration: _consumed, ...rest } = runtime as Record<string, unknown>;
  return Object.isFrozen(runtime) ? Object.freeze(rest) : rest;
}

/**
 * Creates an instance of the component `id` with its newest code; `factory` is the code of the
 * module that asks, used until an update registers a newer one. The returned object stays valid
 * when a hot update replaces the instance: it always speaks for the current one.
 */
export function createHotComponent(id: string, factory: HotFactory, ...args: HotArguments): Omit<ComponentInstance, 'start' | 'end'> {
  const newest = factories.get(id) ?? factory;
  factories.set(id, newest);
  const instance: HotInstance = { args, current: newest(...args), mounted: false, disposed: false };
  const live = instances.get(id) ?? new Set<HotInstance>();
  live.add(instance);
  instances.set(id, live);
  return {
    get node() { return instance.current.node; },
    get ctx() { return instance.current.ctx; },
    get handle() { return instance.current.handle; },
    mount() {
      if (instance.disposed) return;
      instance.mounted = true;
      instance.current.mount();
    },
    dispose() {
      if (instance.disposed) return;
      instance.disposed = true;
      live.delete(instance);
      instance.current.dispose();
    }
  };
}

const firstElement = (nodes: Iterable<Node>): HTMLElement | undefined => {
  for (const node of nodes) if (node instanceof HTMLElement) return node;
  return undefined;
};

/** The parent marks the first element of an instance with the place it is used in; the new one keeps the mark. */
function carryParentMark(previous: ComponentInstance, created: readonly Node[]): void {
  const range: Node[] = [];
  for (let node = previous.start.nextSibling; node && node !== previous.end; node = node.nextSibling) range.push(node);
  const mark = firstElement(range)?.dataset['vxSource'];
  const target = firstElement(created);
  if (mark !== undefined && target) target.dataset['vxSource'] = mark;
}

function replaceInstance(instance: HotInstance, factory: HotFactory): void {
  const previous = instance.current;
  const container = previous.start.parentNode;
  if (!container) throw new Error('the instance is not in the page');
  const node = owners.get(previous.ctx.__vxComponentScope);
  const pending = node ? { parent: node.parent, saved: save(node), index: node.parent.children.indexOf(node) } : undefined;
  replacement = pending;
  const [props, runtime, outputs, content, parts, options] = instance.args;
  try {
    const next = factory(props, withoutHydration(runtime), outputs, content, parts, options);
    const created = Array.from(next.node.childNodes);
    carryParentMark(previous, created);
    // A list or a condition that holds the previous nodes holds the new ones from now on.
    replaceOutputRange(previous.start, previous.end, created);
    container.insertBefore(next.node, previous.start);
    instance.current = next;
    previous.dispose();
    options?.replaced?.(created);
    // Components created while mounting (inside a condition or a list) still take their state back.
    if (instance.mounted) next.mount();
  } catch (error) {
    // The new code failed before taking over: forget what it reported, the previous instance stays.
    const created = replacement?.node;
    if (created && instance.current === previous) {
      const index = created.parent.children.indexOf(created);
      if (index >= 0) created.parent.children.splice(index, 1);
    }
    throw error;
  } finally {
    replacement = undefined;
    counterparts.clear();
  }
}

let remountRequested = false;

/**
 * Tells whether a save since the last call needs the application to be mounted again, and
 * forgets the request. The application entry asks once each update has been applied.
 */
export function takeHotRemountRequest(): boolean {
  const requested = remountRequested;
  remountRequested = false;
  return requested;
}

/**
 * Registers new code for the component `id` and creates its instances again with it, where they
 * are, keeping their state. Returns `false`, and leaves a request for the application to be
 * mounted again, when that is not enough: an instance was mounted by an owner that did not ask to
 * be told about replacements, or the new code failed.
 */
export function replaceHotComponent(id: string, factory: HotFactory): boolean {
  const update = factories.has(id) && factories.get(id) !== factory;
  factories.set(id, factory);
  if (!update || typeof window === 'undefined') return true;
  const live = [...(instances.get(id) ?? [])];
  const ownedElsewhere = live.some((instance) => !instance.args[5]?.parentScope && !instance.args[5]?.replaced) || (alive.get(id) ?? 0) > live.length;
  if (!ownedElsewhere) {
    try {
      for (const instance of live) {
        // An instance inside one that was just replaced is already gone.
        if (!instance.disposed) replaceInstance(instance, factory);
      }
      return true;
    } catch (error) {
      console.error(`[VX] Could not update '${id}' in place; mounting the application again.`, error);
    }
  }
  remountRequested = true;
  return false;
}
