import type { DevtoolsApplicationManifest, DevtoolsBridge } from './index.js';
import { auditAccessibility, currentRoute, domInstanceId, inspectSEO, type MountedDOMNode } from './inspector.js';
import { OVERLAY_CSS } from './overlay-styles-panels.js';
import { accessibilityPanel, bundlePanel, problemsPanel, pwaPanel } from './overlay-tabs-audit.js';
import { components, reactivityPanel, renderComponentDetail } from './overlay-tabs-components.js';
import { dataPanel, externalFrameworkPanel, hydrationPanel, routePanel, seoPanel, visualPanel } from './overlay-tabs-data.js';
import {
  SVG_ICONS,
  TAB_GROUPS,
  buildLabel,
  composedVXElement,
  createActionCard,
  diagnosticPayload,
  errorMessage,
  escapeHtml,
  inertOverlay,
  isRecord,
  kv,
  openAccordions,
  required,
  shouldRenderForCategory,
  statCard,
  type DevtoolsOverlay,
  type DevtoolsOverlayOptions,
  type DevtoolsTab
} from './overlay-ui.js';

export type { DevtoolsOverlay, DevtoolsOverlayOptions, DevtoolsTab } from './overlay-ui.js';

export function mountDevtoolsOverlay(options: DevtoolsOverlayOptions): DevtoolsOverlay {
  if (typeof document === 'undefined') return inertOverlay();
  const host = document.createElement('div');
  host.id = 'vx-devtools-root';
  host.setAttribute('data-vx-devtools', 'true');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = OVERLAY_CSS;
  shadow.appendChild(style);

  const shell = document.createElement('div');
  shell.className = 'shell';
  shell.innerHTML = `
    <button class="pill" type="button" aria-label="Open VX DevTools">
      <span class="logo">VX</span>
      <span class="status-dot ok"></span>
      <span class="status-text">ready</span>
      <span class="problem-count" hidden>0</span>
    </button>
    <div class="picker-banner" hidden>
      <span class="picker-banner-icon">${SVG_ICONS.target}</span>
      <span class="picker-banner-text">Inspection Mode: Click any VX element on page &middot; Esc to cancel</span>
      <button class="picker-banner-cancel" type="button" title="Cancel inspect">&times;</button>
    </div>
    <section class="panel" hidden>
      <header>
        <div class="header-left">
          <div class="brand">
            <span class="brand-badge">VX</span>
            <span class="brand-title">DevTools</span>
          </div>
          <div class="route-pill" title="Current Route">
            <span class="route-icon">&bull;</span>
            <span class="route-label"></span>
          </div>
        </div>
        <div class="header-center">
          <div class="header-status">
            <span class="status-dot ok"></span>
            <span class="status-text">ready</span>
          </div>
        </div>
        <div class="header-actions">
          <button class="header-btn inspect-trigger" type="button" title="Inspect element on page (Esc to exit)">
            <span class="btn-icon">${SVG_ICONS.target}</span>
            <span class="btn-text">Inspect</span>
          </button>
          <button class="header-btn icon-only refresh" type="button" title="Refresh state and reload manifest">
            ${SVG_ICONS.refresh}
          </button>
          <button class="header-btn icon-only maximize-trigger" type="button" title="Toggle maximize / dock">
            ${SVG_ICONS.maximize}
          </button>
          <button class="header-btn icon-only close" type="button" title="Close VX DevTools">
            ${SVG_ICONS.close}
          </button>
        </div>
      </header>
      <div class="panel-body">
        <nav class="tabs" aria-label="DevTools Navigation"></nav>
        <main class="content"></main>
      </div>
      <footer>
        <div class="footer-left">
          <span class="build-state">Development only</span>
        </div>
        <div class="footer-right">
          <span class="footer-kbd">Ctrl/Cmd + Shift + .</span>
        </div>
      </footer>
    </section>
  `;
  shadow.appendChild(shell);

  const pickerOutline = document.createElement('div');
  pickerOutline.className = 'picker-outline';
  pickerOutline.hidden = true;
  shadow.appendChild(pickerOutline);
  (options.root ?? document.body).appendChild(host);

  const pill = required<HTMLButtonElement>(shadow, '.pill');
  const panel = required<HTMLElement>(shadow, '.panel');
  const content = required<HTMLElement>(shadow, '.content');
  const tabs = required<HTMLElement>(shadow, '.tabs');
  const routeLabel = required<HTMLElement>(shadow, '.route-label');
  const statusText = required<HTMLElement>(shadow, '.status-text');
  const statusDot = required<HTMLElement>(shadow, '.status-dot');
  const problemCount = required<HTMLElement>(shadow, '.problem-count');
  const buildState = required<HTMLElement>(shadow, '.build-state');
  const inspectBtn = shadow.querySelector<HTMLButtonElement>('.inspect-trigger');
  const maximizeBtn = shadow.querySelector<HTMLButtonElement>('.maximize-trigger');
  const pickerBanner = required<HTMLElement>(shadow, '.picker-banner');
  const pickerCancelBtn = required<HTMLButtonElement>(shadow, '.picker-banner-cancel');

  let activeTab: DevtoolsTab = 'overview';
  let lastRenderedTab: DevtoolsTab = 'overview';
  let savedContentScrollTop = 0;
  let manifest: DevtoolsApplicationManifest | undefined;
  let selectedElement: HTMLElement | undefined;
  let componentViewMode: 'tree' | 'modules' = 'tree';
  let componentSearchQuery = '';
  let reactivityFilterCategory: 'all' | 'state' | 'derive' | 'effect' = 'all';
  let reactivitySearchQuery = '';
  let a11yFilterSeverity: 'all' | 'error' | 'warning' = 'all';
  let bundleSearchQuery = '';
  let problemsFilterCategory: 'all' | 'error' | 'warning' | 'audit' = 'all';
  let problemsSearchQuery = '';
  let selectedPWAResourceId: string | undefined;
  let savedTreeScrollTop = 0;
  let savedDetailScrollTop = 0;
  let focusedInputSelector: string | undefined;
  let focusedInputCaret: number | undefined;
  let disposed = false;
  let inspectorActive = false;
  let pickerAbort: AbortController | undefined;
  let isPointerActiveInOverlay = false;
  let pendingBackgroundRender = false;
  let renderTimer: ReturnType<typeof setTimeout> | undefined;
  let auditCache: { at: number; issues: ReturnType<typeof auditAccessibility> } | undefined;
  const endpoint = options.manifestEndpoint ?? '/_vx/devtools/manifest';

  for (const group of TAB_GROUPS) {
    const groupHeader = document.createElement('div');
    groupHeader.className = 'nav-category-header';
    groupHeader.textContent = group.title;
    tabs.appendChild(groupHeader);
    for (const tab of group.tabs) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'nav-item';
      button.dataset['tab'] = tab.id;
      button.innerHTML = `
        <span class="nav-icon">${tab.icon}</span>
        <span class="nav-label">${tab.label}</span>
        <span class="nav-badge" hidden></span>
      `;
      button.addEventListener('click', () => {
        activeTab = tab.id;
        render();
      });
      tabs.appendChild(button);
    }
  }

  const navigateToTab = (tab: DevtoolsTab): void => {
    activeTab = tab;
    render();
  };

  const selectNodeInPlace = (entry: MountedDOMNode): void => {
    selectedElement = entry.element;
    // 1. Update selection highlight on tree rows without rebuilding tree DOM
    const allRows = content.querySelectorAll<HTMLButtonElement>('.tree-row');
    for (const r of Array.from(allRows)) {
      r.classList.toggle('selected', r.dataset['nodeId'] === entry.node.id);
    }
    // 2. Update detail panel only, keeping the left tree completely intact
    const detailPanel = content.querySelector<HTMLElement>('.components-detail-panel');
    if (detailPanel) {
      detailPanel.replaceChildren(
        renderComponentDetail(entry, manifest, options.bridge.snapshot(), (target) => updatePickerOutline(target))
      );
    }
  };

  const render = (): void => {
    if (disposed) return;
    const snapshot = options.bridge.snapshot();
    // The audit walks the whole document. With the panel closed only the badge needs it, so one pass per second is enough.
    const now = Date.now();
    if (!panel.hidden || !auditCache || now - auditCache.at >= 1000) auditCache = { at: now, issues: auditAccessibility(document, manifest) };
    const issues = auditCache.issues;
    const current = currentRoute(manifest, location.pathname);
    routeLabel.textContent = current ? `${current.path} · ${current.render}` : location.pathname;

    const errors = snapshot.diagnostics.filter((event) => event.type === 'error').length +
      issues.filter((issue) => issue.severity === 'error').length;
    const warnings = snapshot.diagnostics.filter((event) => event.type === 'update' && (event.payload as Record<string, unknown> | undefined)?.['severity'] === 'warning').length +
      issues.filter((issue) => issue.severity === 'warning').length;
    const totalProblems = snapshot.diagnostics.length + issues.length;

    problemCount.textContent = String(errors || totalProblems);
    problemCount.toggleAttribute('hidden', totalProblems === 0);
    problemCount.className = `problem-count ${errors > 0 ? 'error' : warnings > 0 ? 'warn' : ''}`;

    const isBusy = snapshot.build.at(-1)?.type === 'update';
    statusDot.className = `status-dot ${errors > 0 ? 'error' : isBusy ? 'busy' : 'ok'}`;
    statusText.textContent = errors > 0
      ? `${errors} issue${errors === 1 ? '' : 's'}`
      : isBusy
        ? 'building'
        : 'ready';

    buildState.textContent = buildLabel(snapshot.build.at(-1));
    if (panel.hidden) return;

    // Update active tab buttons and badges
    for (const button of Array.from(tabs.querySelectorAll<HTMLButtonElement>('.nav-item'))) {
      const tabId = button.dataset['tab'] as DevtoolsTab;
      button.classList.toggle('active', tabId === activeTab);
      const badgeEl = button.querySelector<HTMLElement>('.nav-badge');
      if (badgeEl) {
        if (tabId === 'problems' && totalProblems > 0) {
          badgeEl.textContent = String(totalProblems);
          badgeEl.className = `nav-badge ${errors > 0 ? 'error' : 'warn'}`;
          badgeEl.hidden = false;
        } else if (tabId === 'a11y' && issues.length > 0) {
          badgeEl.textContent = String(issues.length);
          badgeEl.className = `nav-badge ${issues.some((i) => i.severity === 'error') ? 'error' : 'warn'}`;
          badgeEl.hidden = false;
        } else if (tabId === 'components' && manifest?.components.length) {
          badgeEl.textContent = String(manifest.components.length);
          badgeEl.className = 'nav-badge';
          badgeEl.hidden = false;
        } else if (tabId === 'reactivity') {
          const reactiveNodes = snapshot.entities.filter((e) => ['state', 'derive', 'effect'].includes(e.category)).length;
          if (reactiveNodes > 0) {
            badgeEl.textContent = String(reactiveNodes);
            badgeEl.className = 'nav-badge';
            badgeEl.hidden = false;
          } else {
            badgeEl.hidden = true;
          }
        } else {
          badgeEl.hidden = true;
        }
      }
    }

    if (inspectBtn) {
      inspectBtn.classList.toggle('active', inspectorActive);
      const btnText = inspectBtn.querySelector('.btn-text');
      if (btnText) btnText.textContent = inspectorActive ? 'Cancel' : 'Inspect';
    }

    // Save scroll positions and input focus before replaceChildren
    if (lastRenderedTab === activeTab) {
      savedContentScrollTop = content.scrollTop;
    } else {
      savedContentScrollTop = 0;
      lastRenderedTab = activeTab;
    }
    const curTree = content.querySelector<HTMLElement>('.components-tree-list');
    if (curTree) savedTreeScrollTop = curTree.scrollTop;
    const curDetail = content.querySelector<HTMLElement>('.components-detail-panel');
    if (curDetail) savedDetailScrollTop = curDetail.scrollTop;

    const activeEl = shadow.activeElement;
    if (activeEl instanceof HTMLInputElement && activeEl.className) {
      focusedInputSelector = '.' + activeEl.className.trim().split(/\s+/).join('.');
      focusedInputCaret = activeEl.selectionStart ?? undefined;
    } else {
      focusedInputSelector = undefined;
      focusedInputCaret = undefined;
    }

    // Save open accordion states before replacing tab DOM
    const openEls = Array.from(content.querySelectorAll<HTMLDetailsElement>('details[open]'));
    for (const el of openEls) {
      const k = el.dataset['accordionKey'];
      if (k) openAccordions.add(k);
    }
    const closedEls = Array.from(content.querySelectorAll<HTMLDetailsElement>('details:not([open])'));
    for (const el of closedEls) {
      const k = el.dataset['accordionKey'];
      if (k) openAccordions.delete(k);
    }

    content.replaceChildren(
      renderTab(
        activeTab,
        snapshot,
        manifest,
        issues,
        selectedElement,
        componentViewMode,
        componentSearchQuery,
        reactivityFilterCategory,
        reactivitySearchQuery,
        a11yFilterSeverity,
        bundleSearchQuery,
        problemsFilterCategory,
        problemsSearchQuery,
        selectedPWAResourceId,
        selectNodeInPlace,
        (mode) => {
          componentViewMode = mode;
          render();
        },
        (query) => {
          componentSearchQuery = query;
          render();
        },
        (cat) => {
          reactivityFilterCategory = cat;
          render();
        },
        (query) => {
          reactivitySearchQuery = query;
          render();
        },
        (sev) => {
          a11yFilterSeverity = sev;
          render();
        },
        (query) => {
          bundleSearchQuery = query;
          render();
        },
        (cat) => {
          problemsFilterCategory = cat;
          render();
        },
        (query) => {
          problemsSearchQuery = query;
          render();
        },
        (resourceId) => {
          selectedPWAResourceId = resourceId;
          render();
        },
        () => {
          inspectorActive = !inspectorActive;
          render();
        },
        (target) => updatePickerOutline(target),
        navigateToTab
      )
    );

    // Restore scroll positions seamlessly across all tabs
    if (savedContentScrollTop > 0) {
      content.scrollTop = savedContentScrollTop;
    }
    const newTree = content.querySelector<HTMLElement>('.components-tree-list');
    if (newTree && savedTreeScrollTop > 0) {
      newTree.scrollTop = savedTreeScrollTop;
    }
    const newDetail = content.querySelector<HTMLElement>('.components-detail-panel');
    if (newDetail && savedDetailScrollTop > 0) {
      newDetail.scrollTop = savedDetailScrollTop;
    }

    // Restore input focus and cursor caret
    if (focusedInputSelector) {
      const elToFocus = content.querySelector<HTMLInputElement>(focusedInputSelector);
      if (elToFocus) {
        elToFocus.focus();
        if (focusedInputCaret !== undefined) {
          try {
            elToFocus.setSelectionRange(focusedInputCaret, focusedInputCaret);
          } catch {
            /* ignore unsupported types */
          }
        }
      }
    }

    if (inspectorActive) activatePicker();
    else deactivatePicker();
  };

  const hasTextSelectionInOverlay = (): boolean => {
    try {
      const sel = (shadow as unknown as { getSelection?: () => Selection }).getSelection?.() ?? window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return false;
      const text = sel.toString();
      if (!text || text.trim().length === 0) return false;
      const range = sel.getRangeAt(0);
      const container = range.commonAncestorContainer;
      const el = container.nodeType === Node.ELEMENT_NODE ? (container as Element) : container.parentElement;
      if (!el) return false;
      return host.contains(el) || shadow.contains(el);
    } catch {
      return false;
    }
  };

  const queueRender = (): void => {
    if (disposed) return;
    if (!panel.hidden && (hasTextSelectionInOverlay() || isPointerActiveInOverlay)) {
      pendingBackgroundRender = true;
      return;
    }
    if (renderTimer) return;
    renderTimer = setTimeout(() => {
      renderTimer = undefined;
      if (disposed) return;
      if (!panel.hidden && (hasTextSelectionInOverlay() || isPointerActiveInOverlay)) {
        pendingBackgroundRender = true;
        return;
      }
      render();
    }, 120);
  };

  const loadManifest = async (): Promise<void> => {
    try {
      const response = await fetch(endpoint, {
        headers: { accept: 'application/json' },
        cache: 'no-store',
        credentials: 'same-origin'
      });
      if (!response.ok) return;
      const value = (await response.json()) as DevtoolsApplicationManifest;
      if (value?.version === 1 && Array.isArray(value.components) && Array.isArray(value.routes)) manifest = value;
    } catch {
      /* devtools remain useful with runtime-only data */
    }
  };

  const refresh = async (): Promise<void> => {
    await loadManifest();
    render();
  };

  const unsubscribe = options.bridge.subscribe((event) => {
    if (event.category === 'hmr' || event.category === 'build') {
      queueRender();
      void loadManifest().finally(queueRender);
      return;
    }
    if (event.category === 'diagnostic' || event.category === 'accessibility' ||
        (!panel.hidden && shouldRenderForCategory(event.category, activeTab))) {
      queueRender();
    }
  });

  const mutation = new MutationObserver(() => {
    if (panel.hidden) return;
    if (['components', 'visual', 'overview'].includes(activeTab)) {
      queueRender();
    }
  });
  mutation.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-vx-source', 'data-vx-widget', 'data-vx-role', 'data-vx-layout', 'data-vx-state']
  });

  const onPointerUp = (): void => {
    if (isPointerActiveInOverlay) {
      isPointerActiveInOverlay = false;
      if (pendingBackgroundRender && !hasTextSelectionInOverlay()) {
        pendingBackgroundRender = false;
        queueRender();
      }
    }
  };
  window.addEventListener('pointerup', onPointerUp, { capture: true });
  // A cancelled gesture or a window switch never delivers pointerup; without these the overlay stops refreshing.
  window.addEventListener('pointercancel', onPointerUp, { capture: true });
  window.addEventListener('blur', onPointerUp);

  const onSelectionChange = (): void => {
    if (pendingBackgroundRender && !hasTextSelectionInOverlay() && !isPointerActiveInOverlay) {
      pendingBackgroundRender = false;
      queueRender();
    }
  };
  document.addEventListener('selectionchange', onSelectionChange);

  shadow.addEventListener('pointerdown', () => {
    isPointerActiveInOverlay = true;
  }, { capture: true });

  const onError = (event: ErrorEvent): void => {
    options.bridge.emit('diagnostic', 'error', `runtime:${Date.now()}`, diagnosticPayload('runtime', event.message, event.filename, event.lineno, event.colno, event.error));
  };
  const onRejection = (event: PromiseRejectionEvent): void => {
    options.bridge.emit('diagnostic', 'error', `promise:${Date.now()}`, diagnosticPayload('runtime', errorMessage(event.reason), undefined, undefined, undefined, event.reason));
  };

  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);

  const keyboard = (event: KeyboardEvent): void => {
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key === '.') {
      event.preventDefault();
      if (panel.hidden) open();
      else close();
    }
    if (event.key === 'Escape' && inspectorActive) {
      inspectorActive = false;
      deactivatePicker();
      render();
    }
  };
  window.addEventListener('keydown', keyboard, true);

  pill.addEventListener('click', () => {
    if (panel.hidden) open();
    else close();
  });
  required<HTMLButtonElement>(shadow, '.close').addEventListener('click', close);
  required<HTMLButtonElement>(shadow, '.refresh').addEventListener('click', () => void refresh());

  inspectBtn?.addEventListener('click', () => {
    inspectorActive = !inspectorActive;
    render();
  });

  pickerCancelBtn.addEventListener('click', () => {
    inspectorActive = false;
    deactivatePicker();
    render();
  });

  maximizeBtn?.addEventListener('click', () => {
    panel.classList.toggle('maximized');
    if (maximizeBtn) {
      const isMax = panel.classList.contains('maximized');
      maximizeBtn.innerHTML = isMax ? SVG_ICONS.minimize : SVG_ICONS.maximize;
      maximizeBtn.title = isMax ? 'Restore floating size' : 'Maximize panel';
    }
  });

  function open(tab?: DevtoolsTab): void {
    if (tab) activeTab = tab;
    panel.hidden = false;
    pill.classList.add('open');
    render();
  }

  function close(): void {
    panel.hidden = true;
    pill.classList.remove('open');
    inspectorActive = false;
    deactivatePicker();
  }

  function toggle(): void {
    if (panel.hidden) open();
    else close();
  }

  function activatePicker(): void {
    pickerBanner.hidden = false;
    if (pickerAbort) return;
    pickerAbort = new AbortController();
    const move = (event: PointerEvent): void => {
      const target = composedVXElement(event);
      updatePickerOutline(target);
    };
    const click = (event: PointerEvent): void => {
      const target = composedVXElement(event);
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      selectedElement = target;
      inspectorActive = false;
      activeTab = 'components';
      deactivatePicker();
      swallowPickedGesture();
      render();
    };
    document.addEventListener('pointermove', move, { capture: true, signal: pickerAbort.signal });
    document.addEventListener('pointerdown', click, { capture: true, signal: pickerAbort.signal });
  }

  /** Picking an element must not also press it: the click that follows the pointerdown is dropped. */
  function swallowPickedGesture(): void {
    const swallow = new AbortController();
    const drop = (event: Event): void => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.type === 'click') swallow.abort();
    };
    for (const type of ['mousedown', 'mouseup', 'pointerup', 'click']) document.addEventListener(type, drop, { capture: true, signal: swallow.signal });
    setTimeout(() => swallow.abort(), 1_000);
  }

  function deactivatePicker(): void {
    pickerBanner.hidden = true;
    pickerAbort?.abort();
    pickerAbort = undefined;
    pickerOutline.hidden = true;
  }

  function updatePickerOutline(target: HTMLElement | undefined): void {
    if (!target) {
      pickerOutline.hidden = true;
      return;
    }
    const rect = target.getBoundingClientRect();
    pickerOutline.hidden = false;
    pickerOutline.style.left = `${Math.max(0, rect.left)}px`;
    pickerOutline.style.top = `${Math.max(0, rect.top)}px`;
    pickerOutline.style.width = `${Math.max(0, rect.width)}px`;
    pickerOutline.style.height = `${Math.max(0, rect.height)}px`;
    const label = target.dataset['vxWidget'] ? `<${target.dataset['vxWidget']}>` : `<${target.localName}>`;
    const role = target.dataset['vxRole'] ? `@${target.dataset['vxRole']}` : target.dataset['vxLayout'] ? `@${target.dataset['vxLayout']}` : '';
    const src = target.dataset['vxSource'];
    // Attribute values come from the inspected page and are shown as text, never parsed as markup.
    const tag = document.createElement('span');
    tag.className = 'picker-tag';
    tag.textContent = `${label}${role ? ` ${role}` : ''}${src ? ` · ${src.split(':').slice(-2).join(':')}` : ''}`;
    pickerOutline.replaceChildren(tag);
  }

  void refresh().then(() => {
    if (options.initiallyOpen) open();
  });

  return {
    open,
    close,
    toggle,
    refresh,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (renderTimer) clearTimeout(renderTimer);
      unsubscribe();
      mutation.disconnect();
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('keydown', keyboard, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('pointercancel', onPointerUp, true);
      window.removeEventListener('blur', onPointerUp);
      document.removeEventListener('selectionchange', onSelectionChange);
      deactivatePicker();
      host.remove();
    }
  };
}

function renderTab(
  tab: DevtoolsTab,
  snapshot: ReturnType<DevtoolsBridge['snapshot']>,
  manifest: DevtoolsApplicationManifest | undefined,
  issues: ReturnType<typeof auditAccessibility>,
  selectedElement: HTMLElement | undefined,
  componentViewMode: 'tree' | 'modules',
  componentSearchQuery: string,
  reactivityCategory: 'all' | 'state' | 'derive' | 'effect',
  reactivitySearchQuery: string,
  a11yFilterSeverity: 'all' | 'error' | 'warning',
  bundleSearchQuery: string,
  problemsFilterCategory: 'all' | 'error' | 'warning' | 'audit',
  problemsSearchQuery: string,
  selectedPWAResourceId: string | undefined,
  selectComponentNode: (entry: MountedDOMNode) => void,
  changeComponentMode: (mode: 'tree' | 'modules') => void,
  changeComponentSearch: (query: string) => void,
  changeReactivityCategory: (cat: 'all' | 'state' | 'derive' | 'effect') => void,
  changeReactivitySearch: (query: string) => void,
  changeA11ySeverity: (sev: 'all' | 'error' | 'warning') => void,
  changeBundleSearch: (query: string) => void,
  changeProblemsSeverity: (cat: 'all' | 'error' | 'warning' | 'audit') => void,
  changeProblemsSearch: (query: string) => void,
  selectPWAResource: (resourceId: string) => void,
  togglePicker: () => void,
  highlightTarget: (target: HTMLElement | undefined) => void,
  navigateToTab: (tab: DevtoolsTab) => void
): HTMLElement {
  switch (tab) {
    case 'overview':
      return overview(snapshot, manifest, issues, navigateToTab, togglePicker);
    case 'components':
      return components(
        manifest,
        snapshot,
        selectedElement ? domInstanceId(selectedElement) : undefined,
        componentViewMode,
        componentSearchQuery,
        selectComponentNode,
        changeComponentMode,
        changeComponentSearch,
        togglePicker,
        highlightTarget
      );
    case 'reactivity':
      return reactivityPanel(
        snapshot.entities,
        reactivityCategory,
        reactivitySearchQuery,
        changeReactivityCategory,
        changeReactivitySearch
      );
    case 'data':
      return dataPanel(snapshot, manifest);
    case 'route':
      return routePanel(manifest, navigateToTab);
    case 'seo':
      return seoPanel(inspectSEO());
    case 'hydration':
      return hydrationPanel(snapshot, manifest, highlightTarget);
    case 'external-framework':
      return externalFrameworkPanel(snapshot, manifest);
    case 'visual':
      return visualPanel(manifest, selectedElement, togglePicker);
    case 'a11y':
      return accessibilityPanel(
        issues,
        a11yFilterSeverity,
        changeA11ySeverity,
        highlightTarget
      );
    case 'bundle':
      return bundlePanel(
        manifest,
        bundleSearchQuery,
        changeBundleSearch,
        navigateToTab
      );
    case 'pwa':
      return pwaPanel(snapshot.pwa, selectedPWAResourceId, selectPWAResource);
    case 'problems':
      return problemsPanel(
        snapshot.diagnostics,
        issues,
        problemsFilterCategory,
        problemsSearchQuery,
        changeProblemsSeverity,
        changeProblemsSearch,
        highlightTarget
      );
  }
}

function overview(
  snapshot: ReturnType<DevtoolsBridge['snapshot']>,
  manifest: DevtoolsApplicationManifest | undefined,
  issues: ReturnType<typeof auditAccessibility>,
  navigateToTab: (tab: DevtoolsTab) => void,
  togglePicker: () => void
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'overview-container';

  const route = currentRoute(manifest, location.pathname);
  const reactiveNodes = snapshot.entities.filter((e) => ['state', 'derive', 'effect'].includes(e.category));
  const dataNodes = snapshot.entities.filter((e) => ['query', 'action'].includes(e.category));
  const errorCount = snapshot.diagnostics.filter((d) => d.type === 'error').length + issues.filter((i) => i.severity === 'error').length;
  const totalProblems = snapshot.diagnostics.length + issues.length;

  // 1. Hero Welcome & Environment Status Banner
  const hero = document.createElement('div');
  hero.className = 'hero-card';
  hero.innerHTML = `
    <div class="hero-left">
      <div class="hero-title">VX Application Mission Control</div>
      <div class="hero-subtitle">High-performance development environment &middot; Fast Refresh connected</div>
      <div class="hero-chips">
        <span class="hero-chip accent" title="Active Route">${escapeHtml(route?.path ?? location.pathname)}</span>
        <span class="hero-chip" title="Rendering Mode">${escapeHtml(route ? `${route.render} · ${route.hydration}` : 'client · full')}</span>
        <span class="hero-chip" title="Adapter Engine">${manifest?.externalFramework?.mode === 'active' ? escapeHtml(manifest.externalFramework.adapterId ?? 'Active') : 'Pure VX'}</span>
        <span class="hero-chip ${errorCount > 0 ? 'error' : 'ok'}" title="Runtime Health">
          <span class="status-dot ${errorCount > 0 ? 'error' : 'ok'}"></span>
          <span>${errorCount > 0 ? `${errorCount} issue${errorCount === 1 ? '' : 's'}` : 'All Systems Nominal'}</span>
        </span>
      </div>
    </div>
  `;
  wrap.appendChild(hero);

  // 2. Interactive KPI Stats Grid
  const cards = document.createElement('div');
  cards.className = 'cards';

  cards.append(
    statCard('Components', String(manifest?.components.length ?? 0), 'compiled .vx modules', () => navigateToTab('components')),
    statCard('Reactivity', String(reactiveNodes.length), 'active state & derive nodes', () => navigateToTab('reactivity')),
    statCard('Data & Cache', String(dataNodes.length), 'queries & action pipelines', () => navigateToTab('data')),
    statCard('Current Route', route?.path ?? location.pathname, route ? `${route.render} · ${route.hydration}` : 'client path', () => navigateToTab('route')),
    statCard('External Framework', manifest?.externalFramework?.mode === 'active' ? manifest.externalFramework.adapterId ?? 'Active' : 'None', manifest?.externalFramework?.integrationVersion ? `integration ${manifest.externalFramework.integrationVersion}` : 'Pure VX', () => navigateToTab('external-framework')),
    statCard('A11y Audit', String(issues.length), issues.length ? `${issues.length} audit issue${issues.length === 1 ? '' : 's'}` : 'no audit issues', () => navigateToTab('a11y'), issues.length ? 'warn' : 'ok'),
    statCard('Problems', String(totalProblems), totalProblems ? `${totalProblems} runtime/build diagnostic${totalProblems === 1 ? '' : 's'}` : 'zero diagnostics', () => navigateToTab('problems'), errorCount > 0 ? 'error' : totalProblems > 0 ? 'warn' : 'ok')
  );
  wrap.appendChild(cards);

  // 3. Quick Actions Section
  const actionsSection = document.createElement('div');
  actionsSection.className = 'quick-actions-section';
  actionsSection.innerHTML = `<div class="section-heading">Quick Actions</div>`;

  const actionsGrid = document.createElement('div');
  actionsGrid.className = 'quick-actions-grid';

  const actionPick = createActionCard(SVG_ICONS.target, 'Inspect Element', 'Click any component on the page to view source, styles and props', togglePicker);
  const actionTree = createActionCard(SVG_ICONS.components, 'Component Tree', 'Explore mounted hierarchy and compiled source files', () => navigateToTab('components'));
  const actionReact = createActionCard(SVG_ICONS.reactivity, 'Reactive State', 'Observe active signals, derivations and dependency flows', () => navigateToTab('reactivity'));
  const actionIssues = createActionCard(SVG_ICONS.problems, 'Review Problems', 'Inspect build diagnostics and accessibility compliance', () => navigateToTab('problems'));

  actionsGrid.append(actionPick, actionTree, actionReact, actionIssues);
  actionsSection.appendChild(actionsGrid);
  wrap.appendChild(actionsSection);

  // 4. Live Diagnostics / Errors Preview (if any)
  if (totalProblems > 0) {
    const diagSection = document.createElement('div');
    diagSection.className = 'diagnostics-preview';
    const diagHeader = document.createElement('div');
    diagHeader.className = 'diagnostics-preview-header';
    diagHeader.innerHTML = `
      <div class="diagnostics-preview-title">
        <span class="diagnostics-preview-icon">${SVG_ICONS.problems}</span>
        <span>Active Diagnostics & Issues (${totalProblems})</span>
      </div>
    `;
    const openProblemsBtn = document.createElement('button');
    openProblemsBtn.className = 'diagnostics-preview-link';
    openProblemsBtn.type = 'button';
    openProblemsBtn.textContent = 'View all in Problems tab →';
    openProblemsBtn.addEventListener('click', () => navigateToTab('problems'));
    diagHeader.appendChild(openProblemsBtn);
    diagSection.appendChild(diagHeader);

    const previewList = document.createElement('div');
    previewList.className = 'diagnostics-preview-list';

    for (const event of [...snapshot.diagnostics].reverse().slice(0, 2)) {
      const payload = isRecord(event.payload) ? event.payload : { message: String(event.payload ?? '') };
      const item = document.createElement('div');
      item.className = 'diagnostics-preview-item';
      item.innerHTML = `
        <span class="badge error">error</span>
        <strong class="diag-code">${escapeHtml(String(payload['code'] ?? event.id ?? 'VX_RUNTIME_ERROR'))}</strong>
        <span class="diag-msg">${escapeHtml(String(payload['message'] ?? 'Unknown diagnostic.'))}</span>
      `;
      previewList.appendChild(item);
    }

    for (const issue of issues.slice(0, 2)) {
      const item = document.createElement('div');
      item.className = 'diagnostics-preview-item';
      item.innerHTML = `
        <span class="badge ${issue.severity}">${issue.severity}</span>
        <strong class="diag-code">${escapeHtml(issue.code)}</strong>
        <span class="diag-msg">${escapeHtml(issue.message)}</span>
      `;
      previewList.appendChild(item);
    }

    diagSection.appendChild(previewList);
    wrap.appendChild(diagSection);
  } else {
    const nominal = document.createElement('div');
    nominal.className = 'diagnostics-empty';
    nominal.innerHTML = `
      <span class="diagnostics-empty-icon">${SVG_ICONS.check}</span>
      <span>All runtime systems nominal &middot; Zero active diagnostics or accessibility defects detected.</span>
    `;
    wrap.appendChild(nominal);
  }

  // 5. Runtime Specs & Dev Isolation Info
  const specs = document.createElement('div');
  specs.className = 'specs-footer';
  specs.append(
    kv('Dev-only isolation', 'Shadow DOM encapsulation · zero production overlay bundle import'),
    kv('Hot Module Replacement', 'Active · state-preserving HMR contract enabled'),
    kv('DevTools Shortcut', 'Ctrl / Cmd + Shift + . (or click the floating badge)')
  );
  wrap.appendChild(specs);

  return wrap;
}
