// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { captureHotState, createHotComponent, replaceHotComponent, restoreHotState, takeHotRemountRequest, trackHotState } from '../src/hot-state.js';
import { state } from '../src/state.js';
import { collectionMount } from '../src/structural.js';

let nextId = 0;
const uniqueId = (name: string): string => `vx:${name}-${nextId += 1}`;

/** A stand-in for a compiled component: a range of nodes, one state, and what the hot update needs. */
function component(id: string, text: (count: number) => string, initial = 0, signature = 'Int=0') {
  const created: { count: { value: number }; scope: object }[] = [];
  const factory = (_props?: unknown, _runtime?: unknown, _outputs?: unknown, _content?: unknown, _parts?: unknown, options?: { parentScope?: object | null; replaced?: (nodes: readonly Node[]) => void }) => {
    const scope = {};
    const count = state(initial);
    const forget = trackHotState(id, scope, options?.parentScope ?? null, { count: [count, signature] });
    const start = document.createComment('start');
    const end = document.createComment('end');
    const node = document.createDocumentFragment();
    node.append(start, document.createTextNode(text(count.value)), end);
    created.push({ count, scope });
    return {
      node, start, end, handle: {}, ctx: { __vxComponentScope: scope },
      mount() { /* nothing to start */ },
      dispose() {
        forget();
        let current: Node | null = start;
        while (current) { const next: Node | null = current.nextSibling; current.parentNode?.removeChild(current); if (current === end) break; current = next; }
      }
    };
  };
  return { factory, created };
}

const nested = { parentScope: {} };

describe('local state when the application is mounted again', () => {
  const counter = (id: string, parent: object | null, initial = 0, signature = 'Int=0') => {
    const scope = {};
    const count = state(initial);
    return { count, scope, forget: trackHotState(id, scope, parent, { count: [count, signature] }) };
  };

  it('gives each new instance the value of the instance in the same place of the tree', () => {
    const page = uniqueId('page');
    const item = uniqueId('item');
    const root = counter(page, null);
    const first = counter(item, root.scope);
    const second = counter(item, root.scope);
    root.count.value = 1;
    first.count.value = 3;
    second.count.value = 7;
    const snapshot = captureHotState();
    for (const instance of [first, second, root]) instance.forget();

    const done = restoreHotState(snapshot);
    const nextRoot = counter(page, null);
    const nextFirst = counter(item, nextRoot.scope);
    const nextSecond = counter(item, nextRoot.scope);
    done();
    expect([nextRoot.count.value, nextFirst.count.value, nextSecond.count.value]).toEqual([1, 3, 7]);

    // After the update is over, a new instance starts from its initial value.
    const later = counter(item, nextRoot.scope);
    expect(later.count.value).toBe(0);
    for (const instance of [later, nextSecond, nextFirst, nextRoot]) instance.forget();
  });

  it('never gives a component the state of an instance that lives somewhere else', () => {
    const page = uniqueId('page');
    const item = uniqueId('item');
    const left = counter(page, null);
    const right = counter(page, null);
    const inRight = counter(item, right.scope);
    inRight.count.value = 9;
    const snapshot = captureHotState();
    for (const instance of [inRight, left, right]) instance.forget();

    const done = restoreHotState(snapshot);
    const nextLeft = counter(page, null);
    const inLeft = counter(item, nextLeft.scope);
    done();
    expect(inLeft.count.value).toBe(0);
    for (const instance of [inLeft, nextLeft]) instance.forget();
  });

  it('keeps the new initial value when the declaration was edited', () => {
    const id = uniqueId('counter');
    const before = counter(id, null);
    before.count.value = 5;
    const snapshot = captureHotState();
    before.forget();
    const done = restoreHotState(snapshot);
    const after = counter(id, null, 10, 'Int=10');
    done();
    expect(after.count.value).toBe(10);
    after.forget();
  });

  it('does not capture an instance that was disposed', () => {
    const id = uniqueId('counter');
    const gone = counter(id, null);
    gone.count.value = 9;
    gone.forget();
    expect(captureHotState().children.some((child) => child.component === id)).toBe(false);
  });
});

describe('replacing the instances of one component', () => {
  it('creates them again where they are, with their state, and leaves the rest alone', () => {
    const id = uniqueId('counter');
    const one = component(id, (count) => `one:${count}`);
    const host = document.createElement('div');
    const before = document.createElement('p');
    const after = document.createElement('p');
    const first = createHotComponent(id, one.factory, {}, {}, {}, {}, {}, nested);
    const second = createHotComponent(id, one.factory, {}, {}, {}, {}, {}, nested);
    host.append(before, first.node, second.node, after);
    first.mount();
    second.mount();
    one.created[0]!.count.value = 4;
    one.created[1]!.count.value = 6;

    const two = component(id, (count) => `two:${count}`);
    takeHotRemountRequest();
    expect(replaceHotComponent(id, two.factory)).toBe(true);
    // Nothing else has to happen: the application is not asked to mount again.
    expect(takeHotRemountRequest()).toBe(false);
    expect(host.textContent).toBe('two:4two:6');
    expect(host.firstChild).toBe(before);
    expect(host.lastChild).toBe(after);

    // The object the parent holds speaks for the new instance.
    second.dispose();
    expect(host.textContent).toBe('two:4');
    // An instance created later by a module that was not updated uses the newest code.
    const third = createHotComponent(id, one.factory, {}, {}, {}, {}, {}, nested);
    host.append(third.node);
    expect(host.textContent).toBe('two:4two:0');
    first.dispose();
    third.dispose();
    expect(host.textContent).toBe('');
  });

  it('replaces in place an instance whose owner asked to be told, and tells it the new nodes', () => {
    const id = uniqueId('page');
    const one = component(id, () => 'one');
    const host = document.createElement('div');
    const told: (readonly Node[])[] = [];
    const page = createHotComponent(id, one.factory, {}, {}, {}, {}, {}, { replaced: (nodes) => { told.push(nodes); } });
    host.append(page.node);
    page.mount();
    one.created[0]!.count.value = 4;
    takeHotRemountRequest();
    const two = component(id, (count) => `two:${count}`);
    expect(replaceHotComponent(id, two.factory)).toBe(true);
    expect(takeHotRemountRequest()).toBe(false);
    expect(host.textContent).toBe('two:4');
    expect(told).toHaveLength(1);
    expect(told[0]!.every((node) => node.parentNode === host)).toBe(true);
    page.dispose();
    expect(host.textContent).toBe('');
  });

  it('asks for the application to be mounted again when the router owns an instance', () => {
    const id = uniqueId('page');
    const one = component(id, () => 'one');
    const host = document.createElement('div');
    const page = createHotComponent(id, one.factory, {}, {}, {}, {});
    host.append(page.node);
    takeHotRemountRequest();
    expect(replaceHotComponent(id, component(id, () => 'two').factory)).toBe(false);
    expect(host.textContent).toBe('one');
    // The request is answered once.
    expect(takeHotRemountRequest()).toBe(true);
    expect(takeHotRemountRequest()).toBe(false);
    // The application that mounts again gets the new code, also from a module that was not updated.
    page.dispose();
    const again = createHotComponent(id, one.factory, {}, {}, {}, {});
    host.append(again.node);
    expect(host.textContent).toBe('two');
    again.dispose();
  });

  it('asks for the application to be mounted again when an instance was mounted by other means', () => {
    const id = uniqueId('widget');
    const one = component(id, () => 'one');
    const loose = one.factory({}, {}, {}, {}, {}, nested);
    expect(replaceHotComponent(id, one.factory)).toBe(true);
    expect(replaceHotComponent(id, component(id, () => 'two').factory)).toBe(false);
    loose.dispose();
  });

  it('keeps the previous instance, and its state, when the new code fails', () => {
    const id = uniqueId('counter');
    const one = component(id, (count) => `one:${count}`);
    const host = document.createElement('div');
    const instance = createHotComponent(id, one.factory, {}, {}, {}, {}, {}, nested);
    host.append(instance.node);
    one.created[0]!.count.value = 2;
    const errors: unknown[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => { errors.push(args); };
    try {
      expect(replaceHotComponent(id, () => { throw new Error('broken'); })).toBe(false);
    } finally { console.error = original; }
    expect(errors).toHaveLength(1);
    expect(takeHotRemountRequest()).toBe(true);
    expect(host.textContent).toBe('one:0');
    expect(one.created[0]!.count.value).toBe(2);
    expect(captureHotState().children.filter((child) => child.component === id)).toHaveLength(1);
    instance.dispose();
  });

  it('tells the list that holds the instances, so it still moves and removes them', async () => {
    const settled = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 10); });
    const id = uniqueId('row');
    const one = component(id, () => 'old');
    const host = document.createElement('div');
    const anchor = document.createComment('list');
    host.append(anchor);
    const items = state(['a', 'b', 'c']);
    const stop = collectionMount(anchor, () => items.value, (item) => item, (item) => {
      const row = createHotComponent(id, one.factory, {}, {}, {}, {}, {}, nested);
      const node = document.createDocumentFragment();
      node.append(row.node, document.createTextNode(`-${item.value} `));
      return { node, cleanup: () => row.dispose() };
    });
    expect(host.textContent).toBe('old-a old-b old-c ');

    expect(replaceHotComponent(id, component(id, () => 'new').factory)).toBe(true);
    expect(host.textContent).toBe('new-a new-b new-c ');
    // Moving the rows moves the new nodes, and the old ones do not come back.
    items.value = ['c', 'a', 'b'];
    await settled();
    expect(host.textContent).toBe('new-c new-a new-b ');
    items.value = ['b'];
    await settled();
    expect(host.textContent).toBe('new-b ');
    stop();
    expect(host.textContent).toBe('');
  });

  it('does nothing the first time a component registers', () => {
    const id = uniqueId('counter');
    expect(replaceHotComponent(id, component(id, () => 'one').factory)).toBe(true);
  });
});
