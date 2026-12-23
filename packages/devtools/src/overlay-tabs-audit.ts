import type { DevtoolsApplicationManifest, DevtoolsEvent } from './index.js';

import type { PWAInspectorResource, PWAInspectorSnapshot } from './pwa.js';

import { type auditAccessibility, componentInclusionReasons } from './inspector.js';

import { type DevtoolsTab, SVG_ICONS, badge, cssEscape, empty, escapeHtml, formatBytes, formatTimestamp, isRecord, jsonBlock, kv, section, statCard, text } from './overlay-ui.js';

export function accessibilityPanel(
  issues: ReturnType<typeof auditAccessibility>,
  severityFilter: 'all' | 'error' | 'warning',
  onFilterSeverity: (sev: 'all' | 'error' | 'warning') => void,
  highlightTarget: (target: HTMLElement | undefined) => void
): HTMLElement {
  const wrap = section('Accessibility Quick Audit & Remediation');

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warnCount = issues.filter((i) => i.severity === 'warning').length;

  const cards = document.createElement('div');
  cards.className = 'cards';
  cards.append(
    statCard('Audit Status', issues.length === 0 ? 'Passed' : `${issues.length} Issues`, issues.length === 0 ? 'all automated checks pass' : 'remediation needed', undefined, issues.length === 0 ? 'ok' : errorCount > 0 ? 'error' : 'warn'),
    statCard('Critical Errors', String(errorCount), 'WCAG Level A blockers', () => onFilterSeverity('error'), errorCount > 0 ? 'error' : 'ok'),
    statCard('Warnings', String(warnCount), 'best practice recommendations', () => onFilterSeverity('warning'), warnCount > 0 ? 'warn' : 'ok')
  );
  wrap.append(cards);

  if (issues.length === 0) {
    const passedBanner = document.createElement('div');
    passedBanner.className = 'diagnostics-empty';
    passedBanner.innerHTML = `
      <div class="diagnostics-empty-icon">${SVG_ICONS.check}</div>
      <div>
        <strong>All automated accessibility audits passed!</strong>
        <p style="margin:2px 0 0;font-size:11px;color:#94a3b8;">No missing image alt tags, duplicate IDs, or unlabelled form inputs found on the active DOM.</p>
      </div>
    `;
    wrap.append(passedBanner);
    return wrap;
  }

  // Filter Toolbar
  const toolbar = document.createElement('div');
  toolbar.className = 'panel-toolbar';

  const filterGroup = document.createElement('div');
  filterGroup.className = 'filter-pills';

  const filterOpts: Array<{ id: 'all' | 'error' | 'warning'; label: string; count: number }> = [
    { id: 'all', label: 'All Issues', count: issues.length },
    { id: 'error', label: 'Errors', count: errorCount },
    { id: 'warning', label: 'Warnings', count: warnCount }
  ];

  for (const opt of filterOpts) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-pill ${severityFilter === opt.id ? 'active' : ''}`;
    btn.textContent = `${opt.label} (${opt.count})`;
    btn.addEventListener('click', () => onFilterSeverity(opt.id));
    filterGroup.appendChild(btn);
  }

  toolbar.append(filterGroup);
  wrap.append(toolbar);

  const filtered = issues.filter((issue) => (severityFilter === 'all' ? true : issue.severity === severityFilter));

  const list = document.createElement('div');
  list.className = 'a11y-list';

  for (const issue of filtered) {
    const row = document.createElement('div');
    row.className = `a11y-card ${issue.severity}`;

    const top = document.createElement('div');
    top.className = 'a11y-card-top';
    top.innerHTML = `
      <div class="a11y-card-title">
        <span class="badge ${issue.severity}">${issue.severity}</span>
        <strong class="diag-code">${escapeHtml(issue.code)}</strong>
      </div>
    `;

    if (issue.sourceId) {
      const locateBtn = document.createElement('button');
      locateBtn.type = 'button';
      locateBtn.className = 'btn-locate';
      locateBtn.innerHTML = `${SVG_ICONS.locate} <span>Locate in DOM</span>`;
      locateBtn.addEventListener('click', () => {
        const el = document.querySelector<HTMLElement>(`[data-vx-source="${cssEscape(issue.sourceId!)}"]`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          highlightTarget(el);
          setTimeout(() => highlightTarget(undefined), 2000);
        }
      });
      top.appendChild(locateBtn);
    }

    const msg = document.createElement('div');
    msg.className = 'a11y-card-msg';
    msg.textContent = issue.message;

    const meta = document.createElement('div');
    meta.className = 'a11y-card-meta';
    if (issue.source) {
      meta.innerHTML = `<span class="muted">Source: <code>${escapeHtml(issue.source.file)}:${issue.source.start.line}:${issue.source.start.column}</code></span>`;
    }

    row.append(top, msg, meta);
    list.appendChild(row);
  }

  wrap.append(list);
  return wrap;
}

export function bundlePanel(
  manifest: DevtoolsApplicationManifest | undefined,
  searchQuery: string,
  onSearch: (q: string) => void,
  navigateToTab: (tab: DevtoolsTab) => void
): HTMLElement {
  const wrap = section('Client Bundle Footprint & Dependency Graph');

  if (!manifest) {
    wrap.append(empty('Development manifest is unavailable.'));
    return wrap;
  }

  const components = manifest.components;
  const totalSourceBytes = components.reduce((sum, c) => sum + c.sourceBytes, 0);
  const totalCssBytes = components.reduce((sum, c) => sum + c.cssBytes, 0);
  const totalBundleBytes = totalSourceBytes + totalCssBytes;
  const interactiveCount = components.filter((c) => c.interactive).length;

  const cards = document.createElement('div');
  cards.className = 'cards';
  cards.append(
    statCard('Total Bundle', formatBytes(totalBundleBytes), 'source + compiled stylesheet footprint', undefined, 'ok'),
    statCard('JavaScript Size', formatBytes(totalSourceBytes), `${components.length} modules (${interactiveCount} interactive)`),
    statCard('CSS Size', formatBytes(totalCssBytes), 'scoped component styles'),
    statCard('Compiled Modules', String(components.length), `${interactiveCount} interactive · ${components.length - interactiveCount} static`, () => navigateToTab('components'), 'ok')
  );
  wrap.append(cards);

  // Search box
  const toolbar = document.createElement('div');
  toolbar.className = 'panel-toolbar';

  const searchBox = document.createElement('div');
  searchBox.className = 'search-box';
  searchBox.innerHTML = `<span class="search-icon">${SVG_ICONS.search}</span>`;
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'search-input bundle-search-input';
  searchInput.placeholder = 'Filter modules by filename...';
  searchInput.value = searchQuery;
  searchInput.addEventListener('input', () => onSearch(searchInput.value));
  searchBox.appendChild(searchInput);

  toolbar.append(searchBox);
  wrap.append(toolbar);

  const q = searchQuery.trim().toLowerCase();
  const sorted = [...components]
    .filter((c) => (q ? c.file.toLowerCase().includes(q) || c.name.toLowerCase().includes(q) : true))
    .sort((a, b) => b.sourceBytes + b.cssBytes - (a.sourceBytes + a.cssBytes));

  if (!sorted.length) {
    wrap.append(empty('No modules match your search filter.'));
    return wrap;
  }

  const list = document.createElement('div');
  list.className = 'bundle-list';

  for (const component of sorted) {
    const card = document.createElement('div');
    card.className = 'bundle-card';

    const compTotal = component.sourceBytes + component.cssBytes;
    const sharePct = totalBundleBytes > 0 ? (compTotal / totalBundleBytes) * 100 : 0;

    const header = document.createElement('div');
    header.className = 'bundle-card-header';
    header.innerHTML = `
      <div>
        <strong class="bundle-file-name">${escapeHtml(component.file)}</strong>
        <span class="badge ${component.interactive ? 'warn' : ''}">${component.interactive ? 'Interactive' : 'Static'}</span>
      </div>
      <div class="bundle-size-text">
        <span class="metric">${formatBytes(compTotal)}</span>
        <span class="muted">(${sharePct.toFixed(1)}%)</span>
      </div>
    `;

    // Progress distribution bar
    const barTrack = document.createElement('div');
    barTrack.className = 'bundle-bar-track';
    barTrack.innerHTML = `<div class="bundle-bar-fill" style="width: ${Math.max(2, sharePct).toFixed(1)}%"></div>`;

    const sub = document.createElement('div');
    sub.className = 'bundle-sub-info';
    sub.innerHTML = `
      <span>JS: <strong>${formatBytes(component.sourceBytes)}</strong></span>
      <span>CSS: <strong>${formatBytes(component.cssBytes)}</strong></span>
      <span>Deps: <strong>${component.dependencies.length}</strong></span>
    `;

    const reasons = componentInclusionReasons(component, manifest);
    const reasonRow = document.createElement('div');
    reasonRow.className = 'bundle-reasons';
    reasonRow.innerHTML = reasons.length
      ? reasons.map((r) => `<span class="bundle-reason-pill">${escapeHtml(r)}</span>`).join('')
      : '<span class="bundle-reason-pill">application dependency root</span>';

    const inspectBtn = document.createElement('button');
    inspectBtn.type = 'button';
    inspectBtn.className = 'btn-locate';
    inspectBtn.style.marginTop = '6px';
    inspectBtn.innerHTML = `${SVG_ICONS.components} <span>Inspect in Components</span>`;
    inspectBtn.addEventListener('click', () => navigateToTab('components'));

    card.append(header, barTrack, sub, reasonRow, inspectBtn);
    list.appendChild(card);
  }

  wrap.append(list);
  return wrap;
}

export function pwaPanel(events: readonly DevtoolsEvent[], selectedResourceId: string | undefined, selectResource: (resourceId: string) => void): HTMLElement {
  const wrap = section('PWA & Service Worker');
  const payload = events.at(-1)?.payload;
  if (!isPWAInspectorSnapshot(payload)) {
    wrap.append(empty('PWA inspector is waiting for the browser and the framework-owned Service Worker. In vx dev the worker is not registered by default; build/preview or an installed PWA exposes live cache state.'));
    return wrap;
  }
  const cards = document.createElement('div');
  cards.className = 'cards pwa-cards';
  cards.append(
    statCard('Service Worker', payload.serviceWorker.status, payload.serviceWorker.version ? `version ${payload.serviceWorker.version} · scope ${payload.serviceWorker.scope ?? 'unknown'}` : payload.serviceWorker.scope ?? 'not active'),
    statCard('Manifest', payload.manifest.valid ? 'valid' : payload.manifest.configured ? 'invalid' : 'not configured', payload.manifest.installableMetadata ? 'installable metadata' : 'installable metadata unavailable'),
    statCard('Precache', `${payload.precache.resources} resources`, formatBytes(payload.precache.bytes)),
    statCard('Network', payload.network, 'browser connectivity signal'),
    statCard('Update', payload.update.state, payload.update.strategy ?? 'no update strategy'),
    statCard('Storage', formatBytes(payload.storage.managedBytes), `${payload.storage.managedCaches} managed caches`),
    statCard('Push', payload.push.configured ? payload.push.subscription : 'not configured', payload.push.configured ? 'subscription state only · endpoint hidden' : 'optional capability'),
    statCard('Notifications', payload.notifications.configured ? payload.notifications.permission : 'not configured', 'permission is never requested by DevTools'),
    statCard('Background', payload.background.sync || payload.background.periodicSync ? [payload.background.sync ? 'sync' : '', payload.background.periodicSync ? 'periodic' : ''].filter(Boolean).join(' + ') : 'not configured', 'capability state')
  );
  wrap.append(cards);
  if (payload.serviceWorker.scriptFingerprint) wrap.append(kv('Code integrity', payload.serviceWorker.scriptFingerprint));
  if (payload.storage.originUsageBytes !== undefined) wrap.append(kv('Origin storage', `${formatBytes(payload.storage.originUsageBytes)}${payload.storage.quotaBytes !== undefined ? ` / ${formatBytes(payload.storage.quotaBytes)} quota` : ''}`));

  const cacheSection = document.createElement('div');
  cacheSection.className = 'pwa-cache-groups';
  const cacheTitle = document.createElement('h3');
  cacheTitle.textContent = 'Runtime / document cache';
  cacheSection.append(cacheTitle);
  if (!payload.caches.length) cacheSection.append(empty('No runtime/document cache entries are currently visible.'));
  else {
    for (const group of payload.caches) {
      const row = document.createElement('div');
      row.className = 'pwa-cache-row';
      row.append(text(group.label, 'primary'), text(String(group.entries), 'metric'), text(formatBytes(group.bytes), 'muted'), badge(group.strategy));
      cacheSection.append(row);
    }
  }
  wrap.append(cacheSection);

  const why = document.createElement('div');
  why.className = 'pwa-why';
  const whyTitle = document.createElement('h3');
  whyTitle.textContent = 'Why cached?';
  why.append(whyTitle);
  if (!payload.resources.length) {
    why.append(empty('No framework-managed cached resource is available to inspect.'));
  } else {
    const select = document.createElement('select');
    select.className = 'pwa-resource-select';
    select.setAttribute('aria-label', 'Cached resource');
    for (const resource of payload.resources) {
      const option = document.createElement('option');
      option.value = resource.id;
      option.textContent = `${resource.pathname} · ${resource.cache}`;
      select.append(option);
    }
    const selected = payload.resources.find((resource) => resource.id === selectedResourceId) ??
      payload.resources.find((resource) => resource.pathname === location.pathname) ??
      payload.resources[0]!;
    select.value = selected.id;
    select.addEventListener('change', () => selectResource(select.value));
    why.append(select, pwaResourceReason(selected));
    if (payload.truncatedResources) why.append(text('Resource list is bounded to 512 entries; aggregate counts remain authoritative.', 'muted'));
  }
  wrap.append(why);
  if (payload.diagnostics.length) wrap.append(jsonBlock('Recent PWA security diagnostics', payload.diagnostics.slice(-20)));
  return wrap;
}

function pwaResourceReason(resource: PWAInspectorResource): HTMLElement {
  const details = document.createElement('div');
  details.className = 'pwa-reason';
  details.append(
    kv('Resource', resource.pathname),
    kv('Cached because', resource.reason),
    kv('Revision', resource.revision ?? 'not recorded'),
    kv('Last update', resource.storedAt !== undefined ? formatTimestamp(resource.storedAt) : 'activation/build time unavailable'),
    kv('Source', resource.source),
    kv('Cache', `${resource.cache} · ${resource.strategy} · ${formatBytes(resource.bytes)}`)
  );
  if (resource.stale) details.append(kv('State', `stale${resource.invalidatedAt !== undefined ? ` since ${formatTimestamp(resource.invalidatedAt)}` : ''}`));
  if (resource.tags?.length) details.append(kv('Render tags', resource.tags.join(', ')));
  return details;
}

function isPWAInspectorSnapshot(value: unknown): value is PWAInspectorSnapshot {
  return isRecord(value) && value['version'] === 1 && isRecord(value['serviceWorker']) && isRecord(value['manifest']) && Array.isArray(value['resources']) && Array.isArray(value['caches']);
}

export function problemsPanel(
  events: readonly DevtoolsEvent[],
  issues: ReturnType<typeof auditAccessibility>,
  severityFilter: 'all' | 'error' | 'warning' | 'audit',
  searchQuery: string,
  onFilterSeverity: (sev: 'all' | 'error' | 'warning' | 'audit') => void,
  onSearch: (q: string) => void,
  highlightTarget: (target: HTMLElement | undefined) => void
): HTMLElement {
  const wrap = section('Problems & Diagnostics Center');

  const diagItems: Array<{
    type: 'diagnostic' | 'a11y';
    severity: 'error' | 'warning' | 'info';
    code: string;
    message: string;
    file?: string | undefined;
    line?: number | undefined;
    col?: number | undefined;
    sourceId?: string | undefined;
    raw?: unknown;
  }> = [];

  for (const event of [...events].reverse().slice(0, 100)) {
    const payload = isRecord(event.payload) ? event.payload : { message: String(event.payload ?? '') };
    const rawSev = String(payload['severity'] ?? (event.type === 'error' ? 'error' : event.type === 'update' ? 'warning' : 'info')).toLowerCase();
    const severity: 'error' | 'warning' | 'info' = rawSev === 'error' ? 'error' : rawSev === 'warning' ? 'warning' : 'info';
    const code = String(payload['code'] ?? event.id ?? 'VX_RUNTIME_ERROR');
    const message = String(payload['message'] ?? 'Unknown diagnostic.');
    const file = typeof payload['file'] === 'string' ? payload['file'] : undefined;
    const line = typeof payload['line'] === 'number' ? payload['line'] : undefined;
    const col = typeof payload['column'] === 'number' ? payload['column'] : undefined;
    diagItems.push({ type: 'diagnostic', severity, code, message, file, line, col, raw: event.payload });
  }

  for (const issue of issues) {
    diagItems.push({
      type: 'a11y',
      severity: issue.severity,
      code: issue.code,
      message: issue.message,
      file: issue.source?.file,
      line: issue.source?.start.line,
      col: issue.source?.start.column,
      sourceId: issue.sourceId,
      raw: issue
    });
  }

  const totalErrors = diagItems.filter((i) => i.severity === 'error').length;
  const totalWarnings = diagItems.filter((i) => i.severity === 'warning').length;

  const cards = document.createElement('div');
  cards.className = 'cards';
  cards.append(
    statCard('Health Status', diagItems.length === 0 ? 'Healthy' : `${diagItems.length} Issues`, diagItems.length === 0 ? 'zero defects reported' : 'issues require attention', undefined, diagItems.length === 0 ? 'ok' : totalErrors > 0 ? 'error' : 'warn'),
    statCard('Errors', String(totalErrors), 'runtime & build exceptions', () => onFilterSeverity('error'), totalErrors > 0 ? 'error' : 'ok'),
    statCard('Warnings', String(totalWarnings), 'deprecation & audit warnings', () => onFilterSeverity('warning'), totalWarnings > 0 ? 'warn' : 'ok')
  );
  wrap.append(cards);

  if (diagItems.length === 0) {
    const emptyBanner = document.createElement('div');
    emptyBanner.className = 'diagnostics-empty';
    emptyBanner.innerHTML = `
      <div class="diagnostics-empty-icon">${SVG_ICONS.check}</div>
      <div>
        <strong>All systems operational!</strong>
        <p style="margin:2px 0 0;font-size:11px;color:#94a3b8;">No runtime errors, build diagnostics, or accessibility audit issues recorded.</p>
      </div>
    `;
    wrap.append(emptyBanner);
    return wrap;
  }

  // Toolbar
  const toolbar = document.createElement('div');
  toolbar.className = 'panel-toolbar';

  const filterGroup = document.createElement('div');
  filterGroup.className = 'filter-pills';

  const opts: Array<{ id: 'all' | 'error' | 'warning' | 'audit'; label: string; count: number }> = [
    { id: 'all', label: 'All', count: diagItems.length },
    { id: 'error', label: 'Errors', count: totalErrors },
    { id: 'warning', label: 'Warnings', count: totalWarnings },
    { id: 'audit', label: 'A11y Audit', count: issues.length }
  ];

  for (const opt of opts) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-pill ${severityFilter === opt.id ? 'active' : ''}`;
    btn.textContent = `${opt.label} (${opt.count})`;
    btn.addEventListener('click', () => onFilterSeverity(opt.id));
    filterGroup.appendChild(btn);
  }

  const searchBox = document.createElement('div');
  searchBox.className = 'search-box';
  searchBox.innerHTML = `<span class="search-icon">${SVG_ICONS.search}</span>`;
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'search-input problems-search-input';
  searchInput.placeholder = 'Filter problems by code, message or file...';
  searchInput.value = searchQuery;
  searchInput.addEventListener('input', () => onSearch(searchInput.value));
  searchBox.appendChild(searchInput);

  toolbar.append(filterGroup, searchBox);
  wrap.append(toolbar);

  const q = searchQuery.trim().toLowerCase();
  const filtered = diagItems.filter((item) => {
    if (severityFilter === 'error' && item.severity !== 'error') return false;
    if (severityFilter === 'warning' && item.severity !== 'warning') return false;
    if (severityFilter === 'audit' && item.type !== 'a11y') return false;
    if (q) {
      return item.code.toLowerCase().includes(q) || item.message.toLowerCase().includes(q) || (item.file && item.file.toLowerCase().includes(q));
    }
    return true;
  });

  if (!filtered.length) {
    wrap.append(empty('No problems match the current filter.'));
    return wrap;
  }

  const list = document.createElement('div');
  list.className = 'problems-list';

  for (const item of filtered) {
    const row = document.createElement('div');
    row.className = `problem ${item.severity}`;

    const top = document.createElement('div');
    top.className = 'problem-top-row';
    top.innerHTML = `
      <span class="badge ${item.severity}">${item.severity}</span>
      <strong class="diag-code">${escapeHtml(item.code)}</strong>
      ${item.type === 'a11y' ? '<span class="badge">a11y</span>' : '<span class="badge">runtime</span>'}
    `;

    const msg = document.createElement('div');
    msg.className = 'problem-message';
    msg.textContent = item.message;

    const meta = document.createElement('div');
    meta.className = 'problem-meta';
    if (item.file) {
      meta.innerHTML = `<span>Source: <code>${escapeHtml(item.file)}${item.line ? `:${item.line}:${item.col ?? 1}` : ''}</code></span>`;
    }

    if (item.sourceId) {
      const locateBtn = document.createElement('button');
      locateBtn.type = 'button';
      locateBtn.className = 'btn-locate';
      locateBtn.innerHTML = `${SVG_ICONS.locate} <span>Locate in DOM</span>`;
      locateBtn.addEventListener('click', () => {
        const el = document.querySelector<HTMLElement>(`[data-vx-source="${cssEscape(item.sourceId!)}"]`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          highlightTarget(el);
          setTimeout(() => highlightTarget(undefined), 2000);
        }
      });
      meta.appendChild(locateBtn);
    }

    row.append(top, msg, meta);

    if (item.raw && typeof item.raw === 'object' && Object.keys(item.raw as object).length > 2) {
      row.appendChild(jsonBlock('Diagnostic Payload', item.raw));
    }

    list.appendChild(row);
  }

  wrap.append(list);
  return wrap;
}
