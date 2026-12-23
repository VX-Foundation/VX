// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { state } from '../src/state.js';
import { setText, setAttribute, setWidgetProperty, markWidget, on, conditionalMount, collectionMount, listMount, selectPatternBranch } from '../src/dom.js';

describe('DOM Primitives', () => {

  it('updates text content correctly', () => {
    const el = document.createElement('div');
    
    setText(el, 'Hello');
    expect(el.textContent).toBe('Hello');

    setText(el, 42);
    expect(el.textContent).toBe('42');
    
    // Test that it doesn't do unnecessary DOM updates
    let setterCalled = false;
    Object.defineProperty(el, 'textContent', {
      get() { return '42'; },
      set(_v) { setterCalled = true; }
    });
    
    setText(el, 42);
    expect(setterCalled).toBe(false); // Should not have called setter
  });

  it('updates attributes correctly', () => {
    const el = document.createElement('div');

    setAttribute(el, 'id', 'my-id');
    expect(el.getAttribute('id')).toBe('my-id');

    setAttribute(el, 'disabled', true);
    expect(el.hasAttribute('disabled')).toBe(true);
    expect(el.getAttribute('disabled')).toBe('');

    setAttribute(el, 'disabled', false);
    expect(el.hasAttribute('disabled')).toBe(false);

    setAttribute(el, 'class', null);
    expect(el.hasAttribute('class')).toBe(false);
  });

  it('binds events correctly', () => {
    const el = document.createElement('button');
    const handler = vi.fn();

    on(el, 'click', handler);

    el.click();
    expect(handler).toHaveBeenCalledTimes(1);
  });

});

describe('conditionalMount', () => {

  it('mounts a fragment when condition becomes truthy', async () => {
    const container = document.createElement('div');
    const anchor = document.createComment('if');
    container.appendChild(anchor);

    const visible = state(false);

    conditionalMount(
      anchor,
      () => visible.value,
      () => {
        const span = document.createElement('span');
        span.textContent = 'Visible';
        const frag = document.createDocumentFragment();
        frag.appendChild(span);
        return frag;
      }
    );

    // Initial state: nothing mounted
    expect(container.querySelector('span')).toBeNull();

    // Trigger the condition and wait for the microtask flush
    visible.value = true;
    await Promise.resolve();

    expect(container.querySelector('span')).not.toBeNull();
    expect(container.querySelector('span')!.textContent).toBe('Visible');
  });

  it('unmounts the fragment when condition becomes falsy', async () => {
    const container = document.createElement('div');
    const anchor = document.createComment('if');
    container.appendChild(anchor);

    const visible = state(true);

    conditionalMount(
      anchor,
      () => visible.value,
      () => {
        const span = document.createElement('span');
        span.textContent = 'Visible';
        const frag = document.createDocumentFragment();
        frag.appendChild(span);
        return frag;
      }
    );

    // Initially mounted (effect runs synchronously on first call)
    expect(container.querySelector('span')).not.toBeNull();

    // Condition goes false — wait for microtask flush, then it should unmount
    visible.value = false;
    await Promise.resolve();

    expect(container.querySelector('span')).toBeNull();
  });

});

describe('listMount', () => {

  it('renders an initial list of items', () => {
    const container = document.createElement('div');
    const anchor = document.createComment('list');
    container.appendChild(anchor);

    const items = state([{ id: 1, name: 'A' }, { id: 2, name: 'B' }]);

    listMount(
      anchor,
      () => items.value,
      (item) => item.id,
      (item) => {
        const li = document.createElement('li');
        li.textContent = item.value.name;
        const frag = document.createDocumentFragment();
        frag.appendChild(li);
        return frag;
      }
    );

    const nodes = container.querySelectorAll('li');
    expect(nodes.length).toBe(2);
    expect(nodes[0]!.textContent).toBe('A');
    expect(nodes[1]!.textContent).toBe('B');
  });

  it('removes items that are no longer in the collection', async () => {
    const container = document.createElement('div');
    const anchor = document.createComment('list');
    container.appendChild(anchor);

    const items = state([{ id: 1, name: 'A' }, { id: 2, name: 'B' }]);

    listMount(
      anchor,
      () => items.value,
      (item) => item.id,
      (item) => {
        const li = document.createElement('li');
        li.textContent = item.value.name;
        const frag = document.createDocumentFragment();
        frag.appendChild(li);
        return frag;
      }
    );

    // Remove item 2 and wait for the microtask flush
    items.value = [{ id: 1, name: 'A' }];
    await Promise.resolve();

    const nodes = container.querySelectorAll('li');
    expect(nodes.length).toBe(1);
    expect(nodes[0]!.textContent).toBe('A');
  });

});




describe('Phase 5 structural identity', () => {
  it('preserves a truthy branch while its reactive value changes', async () => {
    const container = document.createElement('div');
    const anchor = document.createComment('if');
    container.appendChild(anchor);
    const value = state({ visible: true, label: 'A' });
    let renders = 0;

    conditionalMount(
      anchor,
      () => value.value.visible ? value.value : null,
      () => {
        renders += 1;
        const input = document.createElement('input');
        input.dataset['vxSource'] = 'stable-input';
        return input;
      }
    );

    const input = container.querySelector('input');
    value.value = { visible: true, label: 'B' };
    await Promise.resolve();

    expect(container.querySelector('input')).toBe(input);
    expect(renders).toBe(1);
  });

  it('moves keyed DOM nodes directly and preserves focus and selection', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const anchor = document.createComment('collection');
    container.appendChild(anchor);
    const items = state([{ id: 1, name: 'One' }, { id: 2, name: 'Two' }]);

    collectionMount(
      anchor,
      () => items.value,
      (item) => item.id,
      (item) => {
        const input = document.createElement('input');
        input.dataset['vxSource'] = 'name-input';
        input.value = item.value.name;
        return input;
      }
    );

    const original = container.querySelectorAll('input')[1]!;
    original.focus();
    original.setSelectionRange(1, 2);
    items.value = [{ id: 2, name: 'Two updated' }, { id: 1, name: 'One' }];
    await Promise.resolve();

    const reordered = container.querySelectorAll('input')[0]!;
    expect(reordered).toBe(original);
    expect(document.activeElement).toBe(original);
    expect(original.selectionStart).toBe(1);
    expect(original.selectionEnd).toBe(2);
    container.remove();
  });

  it('selects literal, named binding, and fallback patterns', () => {
    expect(selectPatternBranch('ready', [{ category: 'literal', text: '"ready"', literal: 'ready' }])?.key).toBe(0);
    expect(selectPatternBranch(
      { status: 'success', data: 42 },
      [{ category: 'named', text: 'Success(value)', name: 'Success', binding: 'value' }]
    )?.values?.['value']).toBe(42);
    expect(selectPatternBranch('other', [], 9)?.key).toBe(9);
  });

  it('renders loading, empty, and error collection branches', async () => {
    const container = document.createElement('div');
    const anchor = document.createComment('collection');
    container.appendChild(anchor);
    const resource = state<{ status: string; data?: unknown[]; error?: Error }>({ status: 'loading' });

    collectionMount(
      anchor,
      () => resource.value,
      (_item, index) => index,
      () => document.createElement('span'),
      {
        loading: () => document.createTextNode('Loading'),
        empty: () => document.createTextNode('Empty'),
        error: (error) => document.createTextNode((error.value as Error).message)
      }
    );

    expect(container.textContent).toBe('Loading');
    resource.value = { status: 'success', data: [] };
    await Promise.resolve();
    expect(container.textContent).toBe('Empty');
    resource.value = { status: 'error', error: new Error('Failed') };
    await Promise.resolve();
    expect(container.textContent).toBe('Failed');
  });
});

describe('Image widget semantics', () => {
  it('keeps intrinsic image dimensions as native attributes instead of Visual styles', () => {
    const image = document.createElement('img');
    markWidget(image, 'Image');
    setWidgetProperty(image, 'Image', 'intrinsicWidth', 1600);
    setWidgetProperty(image, 'Image', 'intrinsicHeight', 900);

    expect(image.getAttribute('width')).toBe('1600');
    expect(image.getAttribute('height')).toBe('900');
    expect(image.style.width).toBe('');
    expect(image.style.height).toBe('');
  });

  it('treats image and iframe loading as native media loading instead of VX busy state', () => {
    const image = document.createElement('img');
    markWidget(image, 'Image');
    setWidgetProperty(image, 'Image', 'loading', 'eager');
    expect(image.getAttribute('loading')).toBe('eager');
    expect(image.hasAttribute('aria-busy')).toBe(false);

    const frame = document.createElement('iframe');
    markWidget(frame, 'IFrame');
    setWidgetProperty(frame, 'IFrame', 'loading', 'eager');
    expect(frame.getAttribute('loading')).toBe('eager');
    expect(frame.hasAttribute('aria-busy')).toBe(false);

    const button = document.createElement('button');
    setWidgetProperty(button, 'Button', 'loading', true);
    expect(button.getAttribute('aria-busy')).toBe('true');
  });

  it('applies image priority, responsive intent, placeholder state, and fallback without leaking semantic props', () => {
    const image = document.createElement('img');
    markWidget(image, 'Image');
    setWidgetProperty(image, 'Image', 'priority', 'high');
    setWidgetProperty(image, 'Image', 'responsive', true);
    setWidgetProperty(image, 'Image', 'placeholder', 'blur');
    setWidgetProperty(image, 'Image', 'fallbackSrc', '/fallback.png');
    setWidgetProperty(image, 'Image', 'src', '/missing.png');

    expect(image.getAttribute('fetchpriority')).toBe('high');
    expect(image.dataset['vxImageResponsive']).toBe('true');
    expect(image.dataset['vxImagePlaceholder']).toBe('blur');
    expect(image.hasAttribute('responsive')).toBe(false);
    expect(image.hasAttribute('placeholder')).toBe(false);
    expect(image.hasAttribute('fallback-src')).toBe(false);

    image.dispatchEvent(new Event('error'));
    expect(image.getAttribute('src')).toBe('/fallback.png');
    image.dispatchEvent(new Event('error'));
    expect(image.dataset['vxImageStatus']).toBe('error');
  });

  it('rejects invalid intrinsic dimensions and image policies', () => {
    const image = document.createElement('img');
    expect(() => setWidgetProperty(image, 'Image', 'intrinsicWidth', 0)).toThrow(/positive safe integer/);
    expect(() => setWidgetProperty(image, 'Image', 'loading', 'later')).toThrow(/lazy.*eager/);
    expect(() => setWidgetProperty(image, 'Image', 'decoding', 'fast')).toThrow(/async.*sync.*auto/);
    expect(() => setWidgetProperty(image, 'Image', 'priority', 'critical')).toThrow(/auto.*high.*low/);
    expect(() => setWidgetProperty(image, 'Image', 'placeholder', 'dominant-color')).toThrow(/none.*blur/);
  });
});


it('applies responsive asset-manifest candidates without replacing Visual sizing', async () => {
  const { applyResponsiveImageManifest } = await import('../src/image.js');
  const image = document.createElement('img');
  image.setAttribute('src', '/products/hero.png');
  image.style.width = '100%';
  const applied = applyResponsiveImageManifest(image, {
    version: 1,
    responsiveImages: [{
      sourcePath: 'public/products/hero.png',
      sourcePublicPath: '/products/hero.png',
      metadata: { width: 1600, height: 900 },
      placeholder: { format: 'webp', dataUri: 'data:image/webp;base64,UklGRg==', width: 32, height: 18, bytes: 7 },
      variants: [
        { width: 320, format: 'webp', publicPath: '/assets/images/hero-320.webp' },
        { width: 640, format: 'webp', publicPath: '/assets/images/hero-640.webp' }
      ]
    }]
  });

  expect(applied).toBe(true);
  expect(image.getAttribute('srcset')).toContain('320w');
  expect(image.getAttribute('sizes')).toBe('100vw');
  expect(image.getAttribute('width')).toBe('1600');
  expect(image.getAttribute('height')).toBe('900');
  expect(image.style.width).toBe('100%');
  expect(image.style.getPropertyValue('--vx-image-placeholder-image')).toContain('data:image/webp;base64,UklGRg==');
  expect(image.dataset['vxImageOptimized']).toBe('responsive');
});

describe('keyed collection updates', () => {
  it('leaves rows that did not move untouched when a row is appended', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const anchor = document.createComment('list');
    container.appendChild(anchor);
    const items = state(['a', 'b']);
    collectionMount(anchor, () => items.value, (item) => item, (item) => {
      const input = document.createElement('input');
      input.name = item.value;
      return input;
    });
    const moved: Node[] = [];
    const observer = new MutationObserver((records) => { for (const record of records) moved.push(...record.removedNodes); });
    observer.observe(container, { childList: true });
    items.value = ['a', 'b', 'c'];
    await new Promise((resolve) => setTimeout(resolve, 10));
    observer.disconnect();
    expect(moved).toEqual([]);
    expect([...container.querySelectorAll('input')].map((input) => input.name)).toEqual(['a', 'b', 'c']);
    items.value = ['c', 'a', 'b'];
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect([...container.querySelectorAll('input')].map((input) => input.name)).toEqual(['c', 'a', 'b']);
    container.remove();
  });
});
