import { describe, expect, it } from 'vitest';
import { parse } from '@vx-foundation/language';
import { PRIMITIVE_SOURCES, WIDGET_REGISTRY } from '../src/index.js';

describe('Accessible WAI-ARIA Headless Primitives (.vx)', () => {
  it('Modal: provides accessible dialog contract with slot support and header/footer regions', () => {
    const modal = WIDGET_REGISTRY.Modal;
    expect(modal).toBeDefined();
    expect(modal.nativeElement).toBe('dialog');
    expect(modal.category).toBe('overlay');

    const propNames = modal.properties.map((p) => p.name);
    expect(propNames).toContain('open');
    expect(propNames).toContain('title');
    expect(propNames).toContain('closeable');
    expect(propNames).toContain('dismissOnBackdrop');
    expect(propNames).toContain('dismissOnEscape');
    expect(propNames).toContain('slot');

    expect(modal.events).toContainEqual({ name: 'onClose', payloadType: 'Void' });

    const contentNames = modal.content.map((c) => c.name);
    expect(contentNames).toContain('default');
    expect(contentNames).toContain('header');
    expect(contentNames).toContain('footer');

    const parseResult = parse(PRIMITIVE_SOURCES.Modal, 'widgets/Modal.vx');
    expect(parseResult.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('Popover: provides accessible trigger and panel regions with open/close events', () => {
    const popover = WIDGET_REGISTRY.Popover;
    expect(popover).toBeDefined();
    expect(popover.category).toBe('overlay');

    const propNames = popover.properties.map((p) => p.name);
    expect(propNames).toContain('open');
    expect(propNames).toContain('placement');
    expect(propNames).toContain('dismissOnEscape');

    expect(popover.events).toContainEqual({ name: 'onClose', payloadType: 'Void' });
    expect(popover.events).toContainEqual({ name: 'onOpen', payloadType: 'Void' });

    const contentNames = popover.content.map((c) => c.name);
    expect(contentNames).toContain('default');
    expect(contentNames).toContain('trigger');

    const parseResult = parse(PRIMITIVE_SOURCES.Popover, 'widgets/Popover.vx');
    expect(parseResult.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('Combobox: provides accessible form control with search and selection events', () => {
    const combobox = WIDGET_REGISTRY.Combobox;
    expect(combobox).toBeDefined();
    expect(combobox.category).toBe('control');
    expect(combobox.groups).toContain('formControl');
    expect(combobox.groups).toContain('interactive');

    const propNames = combobox.properties.map((p) => p.name);
    expect(propNames).toContain('value');
    expect(propNames).toContain('placeholder');
    expect(propNames).toContain('options');
    expect(propNames).toContain('open');
    expect(propNames).toContain('disabled');

    expect(combobox.events).toContainEqual({ name: 'onChange', payloadType: 'String' });
    expect(combobox.events).toContainEqual({ name: 'onSearch', payloadType: 'String' });
    expect(combobox.events).toContainEqual({ name: 'onOpenChange', payloadType: 'Bool' });

    const parseResult = parse(PRIMITIVE_SOURCES.Combobox, 'widgets/Combobox.vx');
    expect(parseResult.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('Tabs: provides accessible tablist navigation with panels region', () => {
    const tabs = WIDGET_REGISTRY.Tabs;
    expect(tabs).toBeDefined();
    expect(tabs.category).toBe('navigation');

    const propNames = tabs.properties.map((p) => p.name);
    expect(propNames).toContain('activeTab');
    expect(propNames).toContain('orientation');

    expect(tabs.events).toContainEqual({ name: 'onTabChange', payloadType: 'String' });

    const contentNames = tabs.content.map((c) => c.name);
    expect(contentNames).toContain('default');
    expect(contentNames).toContain('panels');

    const parseResult = parse(PRIMITIVE_SOURCES.Tabs, 'widgets/Tabs.vx');
    expect(parseResult.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('Toast: provides accessible feedback notification with auto-dismiss contract', () => {
    const toast = WIDGET_REGISTRY.Toast;
    expect(toast).toBeDefined();
    expect(toast.category).toBe('feedback');

    const propNames = toast.properties.map((p) => p.name);
    expect(propNames).toContain('title');
    expect(propNames).toContain('message');
    expect(propNames).toContain('variant');
    expect(propNames).toContain('visible');
    expect(propNames).toContain('duration');
    expect(propNames).toContain('dismissible');
    expect(propNames).toContain('ariaLive');

    expect(toast.events).toContainEqual({ name: 'onDismiss', payloadType: 'Void' });

    const parseResult = parse(PRIMITIVE_SOURCES.Toast, 'widgets/Toast.vx');
    expect(parseResult.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('DataTable: provides data presentation with pagination and sorting contracts', () => {
    const table = WIDGET_REGISTRY.DataTable;
    expect(table).toBeDefined();
    expect(table.category).toBe('data');
    expect(table.nativeElement).toBe('table');

    const propNames = table.properties.map((p) => p.name);
    expect(propNames).toContain('items');
    expect(propNames).toContain('page');
    expect(propNames).toContain('pageSize');
    expect(propNames).toContain('totalItems');
    expect(propNames).toContain('sortBy');
    expect(propNames).toContain('sortDirection');

    expect(table.events).toContainEqual({ name: 'onPageChange', payloadType: 'Number' });
    expect(table.events).toContainEqual({ name: 'onSortChange', payloadType: 'String' });
    expect(table.events).toContainEqual({ name: 'onRowClick', payloadType: 'Any' });

    const contentNames = table.content.map((c) => c.name);
    expect(contentNames).toContain('default');
    expect(contentNames).toContain('header');
    expect(contentNames).toContain('pagination');

    const parseResult = parse(PRIMITIVE_SOURCES.DataTable, 'widgets/DataTable.vx');
    expect(parseResult.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });
});
