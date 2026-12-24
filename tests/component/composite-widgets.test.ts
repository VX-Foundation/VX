// @vitest-environment jsdom
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { compileComponentProject } from '@vx-foundation/compiler/project';
import { nextTick } from '@vx-foundation/runtime/client';
import { createRequestRuntime, createServerRenderContext } from '@vx-foundation/runtime/server';

const PAGE = `#script
  state open: Bool = false
  state expanded: Bool = false
  state tab: String = "a"
  state picked: String = ""
  state listOpen: Bool = false
  state page: Number = 1
  state toast: Bool = true
  state hits: Int = 0
  state notify: Bool = false
  state volume: Float = 45
  state agreed: Bool = false
  state plan: String = "pro"
  const fruits: List<Any> = [{ value: "apple", label: "Apple" }, { value: "pear", label: "Pear" }]
#end script
#view
  View @page {
    Button("Open") { id: "open"  click => open = true }
    Modal @dialogBox {
      open: open
      title: "Settings"
      class: "settings-dialog"
      dataTestId: "modal"
      onClose => open = false
      Text("Modal body")
      content footer {
        Button("Done") { id: "done"  click => hits = hits + 1 }
      }
    }
    Drawer {
      open: open
      title: "Menu"
      side: "left"
      onClose => open = false
      Text("Drawer body")
    }
    Popover {
      open: open
      ariaLabel: "More"
      onOpen => open = true
      onClose => open = false
      content trigger { Text("More") }
      Text("Popover body")
    }
    Accordion("Section") {
      expanded: expanded
      onToggle => expanded = !expanded
      Text("Accordion body")
    }
    Tabs {
      activeTab: tab
      ariaLabel: "Views"
      Button("B") { id: "tab-b"  click => tab = "b" }
      content panels { Text("Panel " + tab) }
    }
    Combobox(picked) {
      options: fruits
      open: listOpen
      ariaLabel: "Fruit"
      onChange => picked = $event
      onOpenChange => listOpen = $event
    }
    Text("Picked: " + picked) { id: "picked" }
    DataTable {
      items: fruits
      page: page
      pageSize: 1
      onPageChange => page = $event
      Text("Rows")
    }
    DataTable { ariaLabel: "Empty table" }
    Toast {
      title: "Saved"
      message: "All good"
      visible: toast
      duration: null
      onDismiss => toast = false
    }
    Tooltip {
      contentText: "Hint"
      Text("Hover me")
    }
    Avatar { name: "ana lima" }
    Badge("New")
    Breadcrumb { Text("Home") }
    Skeleton { width: "120px" }
    Spinner { size: "lg" }
    Switch {
      checked: notify
      label: "Notifications"
      change => notify = $event
    }
    Slider {
      value: volume
      min: 0
      max: 100
      marks: true
      ariaLabel: "Volume"
      change => volume = $event
    }
    ProgressBar {
      value: volume
      showLabel: true
    }
    Checkbox {
      checked: agreed
      label: "Accept terms"
      change => agreed = $event
    }
    Radio {
      name: "plan"
      value: "pro"
      label: "Pro plan"
      selected: plan == "pro"
      change => plan = $event
    }
    Radio {
      name: "plan"
      value: "team"
      label: "Team plan"
      selected: plan == "team"
      change => plan = $event
    }
    Divider { variant: "gradient" }
    Text("Notify: " + String(notify)) { id: "notify-state" }
    Text("Agreed: " + String(agreed)) { id: "agreed-state" }
    Text("Plan: " + plan) { id: "plan-state" }
    Text("Hits: " + String(hits)) { id: "hits" }
  }
  @page { flow: vertical }
  @dialogBox { gap: lg }
#end view
`;

interface ClientModule { default(root: Element, props?: object, runtime?: object): () => void }
interface ServerModule { renderComponent(props: object, context: unknown): Promise<string> | string }

let workspace: string;
let client: ClientModule;
let server: ServerModule;

beforeAll(async () => {
  // Generated modules are loaded natively, so they live where Node resolves them without the test bundler.
  const cache = join(dirname(fileURLToPath(import.meta.url)), '..', 'node_modules', '.cache');
  mkdirSync(cache, { recursive: true });
  workspace = mkdtempSync(join(cache, 'vx-composite-widgets-'));
  const source = join(workspace, 'src');
  mkdirSync(source, { recursive: true });
  writeFileSync(join(source, 'page.vx'), PAGE, 'utf8');

  const result = compileComponentProject(join(source, 'page.vx'), { rootDir: workspace, tsCheck: false });
  expect(result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);

  const artifacts = [...result.artifacts.values()];
  const widgets = artifacts.filter((artifact) => artifact.filePath.startsWith('@vx-foundation/widgets/primitives/'));
  expect(widgets.map((artifact) => artifact.contract.name).sort()).toEqual([
    'Accordion', 'Avatar', 'Badge', 'Breadcrumb', 'Checkbox', 'Combobox', 'DataTable', 'Divider',
    'Drawer', 'Modal', 'Popover', 'ProgressBar', 'Radio', 'Skeleton', 'Slider', 'Spinner',
    'Switch', 'Tabs', 'Toast', 'Tooltip'
  ]);
  for (const artifact of widgets) expect(artifact.source, artifact.contract.name).toContain('#view');

  for (const target of ['client', 'server'] as const) {
    const directory = join(workspace, target);
    mkdirSync(directory, { recursive: true });
    const specifier = `@vx-foundation/runtime/${target}`;
    for (const artifact of artifacts) {
      const code = target === 'client' ? artifact.clientCode : artifact.serverCode;
      writeFileSync(join(directory, artifact.outputFileName), code.replaceAll(`'${specifier}'`, JSON.stringify(import.meta.resolve(specifier))), 'utf8');
    }
  }
  const entry = result.artifacts.get(result.entryId!)!;
  client = await import(/* @vite-ignore */ pathToFileURL(join(workspace, 'client', entry.outputFileName)).href);
  server = await import(/* @vite-ignore */ pathToFileURL(join(workspace, 'server', entry.outputFileName)).href);

  // jsdom does not implement the modal dialog API.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

afterAll(() => rmSync(workspace, { recursive: true, force: true }));

function mount(): HTMLElement {
  const root = document.createElement('main');
  document.body.append(root);
  const unmount = client.default(root);
  onTestFinished(() => {
    unmount();
    root.remove();
  });
  return root;
}

const click = async (element: Element | null | undefined) => {
  expect(element).toBeTruthy();
  (element as HTMLElement).click();
  await nextTick();
};

describe('composite widgets compiled as components', () => {
  it('renders each internal structure in the browser', async () => {
    const root = mount();
    expect(root.querySelector('dialog')).toBeNull();
    expect(root.querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe('Views');
    expect(root.querySelector('[role="tablist"] #tab-b')).toBeTruthy();
    expect(root.querySelector('[role="status"][aria-label="Loading"]')).toBeTruthy();
    expect(root.querySelector('[role="navigation"][aria-label="Breadcrumb"]')?.textContent).toBe('Home');
    expect(root.querySelector('[data-variant="default"]')?.textContent).toBe('New');
    expect(root.querySelector('[aria-label="ana lima"]')?.textContent).toBe('AN');
    expect(root.querySelector('[role="region"][aria-label="Empty table"]')?.textContent).toContain('No records found');
    expect(root.querySelector('[role="status"][aria-live="polite"]')?.textContent).toContain('Saved');
  });

  it('opens and closes the modal as a native dialog with its header, body and footer', async () => {
    const root = mount();
    await click(root.querySelector('#open'));
    const dialog = root.querySelector('dialog')!;
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(dialog.getAttribute('aria-label')).toBe('Settings');
    expect(dialog.getAttribute('data-testid')).toBe('modal');
    expect(dialog.classList.contains('settings-dialog')).toBe(true);
    expect(dialog.querySelector('h2')?.textContent).toBe('Settings');
    expect(dialog.textContent).toContain('Modal body');

    await click(dialog.querySelector('#done'));
    expect(root.querySelector('#hits')?.textContent).toBe('Hits: 1');

    const drawer = root.querySelector('aside[role="dialog"]')!;
    expect(drawer.getAttribute('aria-label')).toBe('Menu');
    expect(drawer.textContent).toContain('Drawer body');
    expect(root.querySelector('[data-placement] [role="dialog"]')?.textContent).toBe('Popover body');

    await click(dialog.querySelector('button[aria-label="Close"]'));
    expect(root.querySelector('dialog')).toBeNull();
    expect(root.querySelector('aside')).toBeNull();
  });

  it('closes the drawer from its overlay and with Escape, but not from inside the panel', async () => {
    const root = mount();
    await click(root.querySelector('#open'));
    const panel = root.querySelector('aside')!;
    await click(panel);
    expect(root.querySelector('aside')).toBeTruthy();
    await click(panel.parentElement);
    expect(root.querySelector('aside')).toBeNull();

    await click(root.querySelector('#open'));
    root.querySelector('aside')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await nextTick();
    expect(root.querySelector('aside')).toBeNull();
  });

  it('toggles the accordion, switches tabs and pages the table', async () => {
    const root = mount();
    const header = [...root.querySelectorAll('button')].find((button) => button.textContent === 'Section')!;
    expect(header.getAttribute('aria-expanded')).toBe('false');
    expect(root.textContent).not.toContain('Accordion body');
    await click(header);
    expect(header.getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelector('[role="region"][aria-label="Section"]')?.textContent).toBe('Accordion body');

    await click(root.querySelector('#tab-b'));
    expect(root.textContent).toContain('Panel b');

    const table = root.querySelector('[role="region"][aria-label="Data Table"]')!;
    const [previous, next] = [...table.querySelectorAll('button')] as [HTMLButtonElement, HTMLButtonElement];
    expect(table.textContent).toContain('Page 1 of 2');
    expect(previous.disabled).toBe(true);
    await click(next);
    expect(table.textContent).toContain('Page 2 of 2');
    expect(next.disabled).toBe(true);
    expect(previous.disabled).toBe(false);
  });

  it('lists the combobox options and reports the chosen one', async () => {
    const root = mount();
    const input = root.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(root.querySelector('[role="listbox"]')).toBeNull();
    input.dispatchEvent(new Event('focus'));
    await nextTick();
    expect(input.getAttribute('aria-expanded')).toBe('true');
    const options = [...root.querySelectorAll('[role="listbox"] [role="option"]')];
    expect(options.map((option) => option.textContent)).toEqual(['Apple', 'Pear']);
    await click(options[1]);
    expect(root.querySelector('#picked')?.textContent).toBe('Picked: pear');
    expect(root.querySelector('[role="listbox"]')).toBeNull();
  });

  it('shows the tooltip on hover and dismisses the toast', async () => {
    const root = mount();
    const anchor = root.querySelector('[data-position="top"]')!;
    expect(root.querySelector('[role="tooltip"]')).toBeNull();
    anchor.dispatchEvent(new MouseEvent('mouseenter'));
    await nextTick();
    expect(root.querySelector('[role="tooltip"]')?.textContent).toBe('Hint');
    anchor.dispatchEvent(new MouseEvent('mouseleave'));
    await nextTick();
    expect(root.querySelector('[role="tooltip"]')).toBeNull();

    await click(root.querySelector('button[aria-label="Dismiss"]'));
    expect(root.textContent).not.toContain('Saved');
  });

  it('renders and updates styled VX control widgets (Switch, Slider, ProgressBar, Checkbox, Radio, Divider)', async () => {
    const root = mount();

    const switchBtn = root.querySelector('button[role="switch"]')!;
    expect(switchBtn.getAttribute('aria-checked')).toBe('false');
    expect(root.querySelector('#notify-state')?.textContent).toBe('Notify: false');
    await click(switchBtn);
    expect(switchBtn.getAttribute('aria-checked')).toBe('true');
    expect(root.querySelector('#notify-state')?.textContent).toBe('Notify: true');

    const sliderInput = root.querySelector<HTMLInputElement>('input[type="range"][aria-label="Volume"]')!;
    expect(sliderInput.value).toBe('45');
    const progressbar = root.querySelector('[role="progressbar"]')!;
    expect(progressbar.getAttribute('aria-valuenow')).toBe('45');
    expect(root.textContent).toContain('45%');

    const checkboxBtn = root.querySelector('button[role="checkbox"]')!;
    expect(checkboxBtn.getAttribute('aria-checked')).toBe('false');
    await click(checkboxBtn);
    expect(checkboxBtn.getAttribute('aria-checked')).toBe('true');
    expect(root.querySelector('#agreed-state')?.textContent).toBe('Agreed: true');

    const radios = [...root.querySelectorAll('button[role="radio"]')];
    expect(radios).toHaveLength(2);
    expect(radios[0]!.getAttribute('aria-checked')).toBe('true');
    expect(radios[1]!.getAttribute('aria-checked')).toBe('false');
    await click(radios[1]);
    expect(radios[1]!.getAttribute('aria-checked')).toBe('true');
    expect(root.querySelector('#plan-state')?.textContent).toBe('Plan: team');

    const divider = root.querySelector('[role="separator"]')!;
    expect(divider.getAttribute('aria-orientation')).toBe('horizontal');
  });

  it('renders the same structure on the server', async () => {
    const runtime = createRequestRuntime({ requestId: 'widgets', routeId: 'home' });
    const context = createServerRenderContext({ runtime, routeId: 'home', requestURL: new URL('https://vx.test/'), hydration: 'full' });
    try {
      const html = await server.renderComponent({}, context);
      expect(html).toContain('role="tablist"');
      expect(html).toContain('role="switch"');
      expect(html).toContain('role="progressbar"');
      expect(html).toContain('role="checkbox"');
      expect(html).toContain('role="radio"');
      expect(html).toContain('role="separator"');
      expect(html).toContain('45%');
      expect(html).toContain('Page 1 of 2');
      expect(html).toContain('No records found');
      expect(html).toContain('aria-label="Loading"');
      expect(html).toContain('>AN<');
      expect(html).not.toContain('<dialog');
      expect(html).not.toContain('Accordion body');
    } finally {
      context.dispose();
      runtime.dispose();
    }
  });
});
