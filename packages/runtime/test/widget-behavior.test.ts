// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { onWidgetEvent, setWidgetProperty } from '../src/dom.js';
import { renderElement } from '../src/server-platform/render-markup.js';

function dialog(): HTMLDialogElement {
  const node = document.createElement('dialog');
  document.body.appendChild(node);
  // jsdom has no top layer: model the two calls the runtime relies on.
  node.showModal = vi.fn(() => { node.setAttribute('open', ''); });
  node.close = vi.fn(() => { node.removeAttribute('open'); node.dispatchEvent(new Event('close')); });
  return node;
}

describe('Modal on a native dialog', () => {
  it('opens as a modal dialog and reports a dismissal through onClose', () => {
    const node = dialog();
    const closed = vi.fn();
    onWidgetEvent(node, 'Modal', 'onClose', closed);
    setWidgetProperty(node, 'Modal', 'open', true);
    expect(node.showModal).toHaveBeenCalledTimes(1);
    node.close();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('does not report a close the application asked for', () => {
    const node = dialog();
    const closed = vi.fn();
    onWidgetEvent(node, 'Modal', 'onClose', closed);
    setWidgetProperty(node, 'Modal', 'open', true);
    setWidgetProperty(node, 'Modal', 'open', false);
    expect(node.hasAttribute('open')).toBe(false);
    expect(closed).not.toHaveBeenCalled();
  });

  it('keeps the dialog open on Escape when dismissOnEscape is false', () => {
    const node = dialog();
    setWidgetProperty(node, 'Modal', 'dismissOnEscape', false);
    expect(node.hasAttribute('dismissonescape')).toBe(false);
    const cancel = new Event('cancel', { cancelable: true });
    node.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    setWidgetProperty(node, 'Modal', 'dismissOnEscape', true);
    const allowed = new Event('cancel', { cancelable: true });
    node.dispatchEvent(allowed);
    expect(allowed.defaultPrevented).toBe(false);
  });

  it('closes on a backdrop click only, and only when allowed', () => {
    const node = dialog();
    const inner = node.appendChild(document.createElement('p'));
    setWidgetProperty(node, 'Modal', 'open', true);
    inner.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(node.close).not.toHaveBeenCalled();
    setWidgetProperty(node, 'Modal', 'dismissOnBackdrop', false);
    node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(node.close).not.toHaveBeenCalled();
    setWidgetProperty(node, 'Modal', 'dismissOnBackdrop', true);
    node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(node.close).toHaveBeenCalledTimes(1);
  });
});

describe('widget outputs', () => {
  it('delivers the chosen date of a DatePicker', () => {
    const input = document.createElement('input');
    input.type = 'date';
    const changed = vi.fn();
    onWidgetEvent(input, 'DatePicker', 'onChange', changed);
    input.value = '2026-05-04';
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(changed.mock.calls[0]?.[0]).toBe('2026-05-04');
  });

  it('reports the files chosen in a FileUpload', () => {
    const input = document.createElement('input');
    input.type = 'file';
    const selected = vi.fn();
    onWidgetEvent(input, 'FileUpload', 'onSelect', selected);
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(selected).toHaveBeenCalledTimes(1);
  });

  it('reports typing and selection from the control inside a Combobox', () => {
    const box = document.createElement('div');
    const input = box.appendChild(document.createElement('input'));
    const searched = vi.fn();
    const changed = vi.fn();
    onWidgetEvent(box, 'Combobox', 'onSearch', searched);
    onWidgetEvent(box, 'Combobox', 'onChange', changed);
    input.value = 'ap';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(searched.mock.calls[0]?.[0]).toBe('ap');
    input.value = 'apple';
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(changed.mock.calls[0]?.[0]).toBe('apple');
  });

  it('delivers the detail of a custom event dispatched from widget content', () => {
    const tabs = document.createElement('div');
    const tab = tabs.appendChild(document.createElement('button'));
    const changed = vi.fn();
    onWidgetEvent(tabs, 'Tabs', 'onTabChange', changed);
    tab.dispatchEvent(new CustomEvent('tabchange', { bubbles: true, detail: 'billing' }));
    expect(changed.mock.calls[0]?.[0]).toBe('billing');
  });

  it('opens an Accordion through the details element, on the client and in server markup', () => {
    const details = document.createElement('details');
    setWidgetProperty(details, 'Accordion', 'expanded', true);
    expect(details.open).toBe(true);
    setWidgetProperty(details, 'Accordion', 'expanded', false);
    expect(details.open).toBe(false);
    const toggled = vi.fn();
    onWidgetEvent(details, 'Accordion', 'onToggle', toggled);
    details.dispatchEvent(new Event('toggle'));
    expect(toggled).toHaveBeenCalledTimes(1);
    expect(renderElement('details', { expanded: true }, '', undefined, 'Accordion')).toContain('<details data-vx-widget="Accordion" open');
    expect(renderElement('details', { expanded: false }, '', undefined, 'Accordion')).not.toContain(' open');
  });
});

describe('attribute values with separators inside an address', () => {
  it('keeps commas that belong to an image address in srcset', async () => {
    const { sanitizeURLAttribute } = await import('../src/security/url.js');
    const context = { attribute: 'srcset', tagName: 'img' };
    expect(sanitizeURLAttribute('/img/a,w_200.jpg 1x, /img/a,w_400.jpg 2x', context)).toBe('/img/a,w_200.jpg 1x, /img/a,w_400.jpg 2x');
    expect(sanitizeURLAttribute('/a.jpg, /b.jpg 2x', context)).toBe('/a.jpg, /b.jpg 2x');
    expect(sanitizeURLAttribute('javascript:alert(1) 1x, /b.jpg 2x', context)).toBe('/b.jpg 2x');
  });

  it('keeps a data image inside a server-rendered style', async () => {
    const { renderAttribute } = await import('../src/server-platform/render-markup.js');
    const html = renderAttribute('style', 'background:url(data:image/png;base64,AAAA);color:red');
    expect(html).toContain('background:url(data:image/png;base64,AAAA)');
    expect(html).toContain('color:red');
  });

  it('never writes markup-bearing attributes on the client', async () => {
    const { setAttribute } = await import('../src/dom.js');
    const frame = document.createElement('iframe');
    setAttribute(frame, 'srcdoc', '<script>alert(1)</script>');
    expect(frame.hasAttribute('srcdoc')).toBe(false);
  });
});

describe('server action failures', () => {
  it('keeps the error code and status, and survives an answer that is not an action payload', async () => {
    const { createServerAction } = await import('../src/rpc.js');
    const { serializeServerValue } = await import('../src/client.js');
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock.mockResolvedValueOnce(new Response(serializeServerValue({ ok: false, error: { message: 'Sign in first.', code: 'VX_UNAUTHORIZED' } }), { status: 401 }));
    const save = createServerAction<[], void>('save');
    await expect(save()).rejects.toMatchObject({ message: 'Sign in first.', code: 'VX_UNAUTHORIZED', status: 401 });
    fetchMock.mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status: 502 }));
    await expect(save()).rejects.toMatchObject({ status: 502 });
    fetchMock.mockRestore();
  }, 30_000);
});

describe('List end of scrolling', () => {
  function scrollingList(): { node: HTMLElement; scrollTo(top: number): void } {
    const node = document.createElement('ul');
    node.style.overflowY = 'auto';
    document.body.appendChild(node);
    let top = 0;
    // jsdom lays nothing out: 1000px of items seen through 200px.
    Object.defineProperty(node, 'scrollHeight', { configurable: true, get: () => 1000 });
    Object.defineProperty(node, 'clientHeight', { configurable: true, get: () => 200 });
    Object.defineProperty(node, 'scrollTop', { configurable: true, get: () => top });
    return { node, scrollTo(next) { top = next; node.dispatchEvent(new Event('scroll')); } };
  }

  it('tells once on each arrival near the end, within half of the visible length by default', () => {
    const { node, scrollTo } = scrollingList();
    const reached = vi.fn();
    const stop = onWidgetEvent(node, 'List', 'onEndReached', reached);
    scrollTo(600);
    expect(reached).not.toHaveBeenCalled();
    scrollTo(700);
    expect(reached).toHaveBeenCalledTimes(1);
    scrollTo(800);
    expect(reached).toHaveBeenCalledTimes(1);
    // Away from the end, as when more items arrive, and back again.
    scrollTo(100);
    scrollTo(800);
    expect(reached).toHaveBeenCalledTimes(2);
    stop();
    scrollTo(100);
    scrollTo(800);
    expect(reached).toHaveBeenCalledTimes(2);
  });

  it('measures the distance with onEndReachedThreshold', () => {
    const { node, scrollTo } = scrollingList();
    const reached = vi.fn();
    onWidgetEvent(node, 'List', 'onEndReached', reached);
    setWidgetProperty(node, 'List', 'onEndReachedThreshold', 0);
    scrollTo(790);
    expect(reached).not.toHaveBeenCalled();
    scrollTo(800);
    expect(reached).toHaveBeenCalledTimes(1);
    expect(node.hasAttribute('onendreachedthreshold')).toBe(false);
  });
});

describe('layout and scrolling properties', () => {
  it('keeps the four directions of a layout and falls back to a column', () => {
    const node = document.createElement('div');
    for (const direction of ['row', 'row-reverse', 'column', 'column-reverse']) {
      setWidgetProperty(node, 'View', 'layout', direction);
      expect(node.style.flexDirection).toBe(direction);
    }
    setWidgetProperty(node, 'View', 'layout', 'diagonal');
    expect(node.style.flexDirection).toBe('column');
  });

  it('turns the bounce of a ScrollView off and back on', () => {
    const node = document.createElement('div');
    const written: Array<[string, string]> = [];
    const setProperty = node.style.setProperty.bind(node.style);
    node.style.setProperty = (name: string, value: string) => { written.push([name, value]); setProperty(name, value); };
    setWidgetProperty(node, 'ScrollView', 'bounces', false);
    setWidgetProperty(node, 'ScrollView', 'bounces', true);
    expect(written).toEqual([['overscroll-behavior', 'none'], ['overscroll-behavior', '']]);
    expect(node.hasAttribute('bounces')).toBe(false);
  });
});

describe('TextArea that grows with its text', () => {
  function area(lineHeight: number, lines: () => number): HTMLTextAreaElement {
    const node = document.createElement('textarea');
    node.style.lineHeight = `${lineHeight}px`;
    document.body.appendChild(node);
    // jsdom lays nothing out: the text takes `lines()` lines, and never less than the rows shown.
    Object.defineProperty(node, 'scrollHeight', { configurable: true, get: () => Math.max(lines(), node.rows) * lineHeight });
    return node;
  }

  it('shows the rows its text needs, between minRows and maxRows', async () => {
    let lines = 1;
    const node = area(20, () => lines);
    setWidgetProperty(node, 'TextArea', 'rows', 3);
    expect(node.rows).toBe(3);
    setWidgetProperty(node, 'TextArea', 'minRows', 2);
    setWidgetProperty(node, 'TextArea', 'maxRows', 5);
    await Promise.resolve();
    expect(node.rows).toBe(2);
    lines = 4;
    node.dispatchEvent(new Event('input'));
    expect(node.rows).toBe(4);
    lines = 9;
    node.dispatchEvent(new Event('input'));
    expect(node.rows).toBe(5);
    // A value written by the application is measured too.
    lines = 1;
    setWidgetProperty(node, 'TextArea', 'value', 'short');
    expect(node.rows).toBe(2);
  });

  it('leaves a text area without minRows and maxRows at its rows', async () => {
    const node = area(20, () => 9);
    setWidgetProperty(node, 'TextArea', 'rows', 3);
    await Promise.resolve();
    node.dispatchEvent(new Event('input'));
    expect(node.rows).toBe(3);
    expect(node.style.minHeight).toBe('');
  });
});
