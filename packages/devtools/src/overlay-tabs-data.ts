import type { DevtoolsApplicationManifest, DevtoolsBridge } from './index.js';

import { inspectExternalFramework } from './external-framework.js';

import { currentRoute, inspectHydration, type inspectSEO, latestMetric, matchedCSSRules, resolvedVisualTokens, sourceIndex } from './inspector.js';

import { type DevtoolsTab, SVG_ICONS, actionRow, button, cssEscape, empty, entities, escapeHtml, formatBytes, jsonBlock, kv, section, statCard, text, truncate } from './overlay-ui.js';

export function dataPanel(snapshot: ReturnType<DevtoolsBridge['snapshot']>, manifest: DevtoolsApplicationManifest | undefined): HTMLElement {
  const wrap = section('Data Cache, Queries & Mutation Actions');
  const active = snapshot.entities.filter((entity) => ['query', 'action', 'cache'].includes(entity.category));
  const route = currentRoute(manifest, location.pathname);

  const cards = document.createElement('div');
  cards.className = 'cards';
  cards.append(
    statCard('Route Cache', route?.cache ? `${route.cache.strategy} (${route.cache.scope})` : 'None', route?.cache ? `tags: ${route.cache.tags.join(', ') || 'none'}` : 'route is not cached', undefined, route?.cache ? 'ok' : undefined),
    statCard('Queries & Actions', String(active.length), `${active.filter((e) => e.category === 'query').length} queries · ${active.filter((e) => e.category === 'action').length} actions`),
    statCard('Cache Events', String(snapshot.renderFabric.length), 'recent Render Fabric observations', undefined, snapshot.renderFabric.length > 0 ? 'ok' : undefined)
  );
  wrap.append(cards);

  wrap.append(entities(active, 'No active query or action entities currently registered.'));

  const queryTags = new Set<string>();
  for (const query of route?.queries ?? []) {
    const component = manifest?.components.find((candidate) => candidate.id === query.module || candidate.file === query.module);
    for (const entry of component?.queries ?? []) if (entry.name === query.name) for (const tag of entry.tags) queryTags.add(tag);
  }
  if (queryTags.size) wrap.append(kv('Active Query Invalidation Tags', [...queryTags].sort().join(', ')));
  if (snapshot.renderFabric.length) wrap.append(jsonBlock('Render Fabric Cache Observations', snapshot.renderFabric.slice(-12)));
  return wrap;
}

export function routePanel(
  manifest: DevtoolsApplicationManifest | undefined,
  navigateToTab: (tab: DevtoolsTab) => void
): HTMLElement {
  const route = currentRoute(manifest, location.pathname);
  const wrap = section('Current Route & Inherited Layouts');

  if (!route) {
    wrap.append(empty('The current URL did not match the development route manifest.'));
    return wrap;
  }

  // Hero Card
  const hero = document.createElement('div');
  hero.className = 'route-hero-card';
  hero.innerHTML = `
    <div class="route-hero-top">
      <div>
        <span class="route-hero-pattern">${escapeHtml(route.path)}</span>
        ${route.name ? `<span class="badge primary">${escapeHtml(route.name)}</span>` : ''}
      </div>
      <span class="badge ok">${escapeHtml(route.render)} rendering</span>
    </div>
    <div class="route-hero-url">Active browser location: <code>${escapeHtml(location.pathname)}</code></div>
  `;
  wrap.append(hero);

  // Layout Pipeline Flow
  const pipelineSection = document.createElement('div');
  pipelineSection.className = 'route-section';
  pipelineSection.innerHTML = `<h3 class="route-section-title">Layout Inheritance Pipeline</h3>`;

  const pipeline = document.createElement('div');
  pipeline.className = 'pipeline-container';

  for (let i = 0; i < route.layouts.length; i++) {
    const l = route.layouts[i]!;
    const step = document.createElement('div');
    step.className = 'pipeline-step';
    step.innerHTML = `<span>Layout ${i + 1}:</span> <strong>${escapeHtml(l.split('/').pop() ?? l)}</strong>`;
    pipeline.appendChild(step);

    const arrow = document.createElement('span');
    arrow.className = 'pipeline-arrow';
    arrow.textContent = '→';
    pipeline.appendChild(arrow);
  }

  const pageStep = document.createElement('div');
  pageStep.className = 'pipeline-step page-step';
  pageStep.style.cursor = 'pointer';
  pageStep.title = 'Inspect page component';
  pageStep.innerHTML = `<span>Page:</span> <strong>${escapeHtml((route.page ?? 'redirect').split('/').pop() ?? 'page.vx')}</strong>`;
  pageStep.addEventListener('click', () => navigateToTab('components'));
  pipeline.appendChild(pageStep);

  pipelineSection.append(pipeline);
  wrap.append(pipelineSection);

  // Rendering & Delivery Cards
  const deliveryCards = document.createElement('div');
  deliveryCards.className = 'cards';
  deliveryCards.append(
    statCard('Rendering Mode', route.render, 'delivery mechanism', undefined, 'ok'),
    statCard('Hydration Strategy', route.hydration, 'client activation model', undefined, route.hydration === 'island' ? 'ok' : undefined),
    statCard('Generation / ISR', route.generation, route.revalidateSeconds !== undefined ? `revalidate: ${route.revalidateSeconds}s` : 'route generation policy', undefined, route.generation === 'incremental' ? 'ok' : undefined),
    statCard('Edge Middleware', manifest?.edgeMiddleware?.configured ? 'Active' : 'None', manifest?.edgeMiddleware?.file ?? 'no src/middleware.ts', undefined, manifest?.edgeMiddleware?.configured ? 'ok' : undefined),
    statCard('Streaming', route.streaming ? 'Enabled' : 'Disabled', 'progressive response chunks'),
    statCard('Preload Strategy', route.preload, 'speculative asset preloading')
  );
  wrap.append(deliveryCards);

  if (route.slots && route.slots.length > 0) {
    const slotsSection = document.createElement('div');
    slotsSection.className = 'route-section';
    slotsSection.innerHTML = `<h3 class="route-section-title">Parallel Route Slots (${route.slots.length})</h3>`;
    const slotsKv = document.createElement('div');
    slotsKv.className = 'detail-kv-grid';
    for (const slot of route.slots) {
      slotsKv.append(
        kv(`@${slot.name} (Layout ${slot.layoutIndex + 1})`, `${slot.page ?? 'no page'}${slot.defaultPage ? ` · fallback: ${slot.defaultPage}` : ''}`)
      );
    }
    slotsSection.append(slotsKv);
    wrap.append(slotsSection);
  }

  if (route.interceptions && route.interceptions.length > 0) {
    const intSection = document.createElement('div');
    intSection.className = 'route-section';
    intSection.innerHTML = `<h3 class="route-section-title">Route Interceptions (${route.interceptions.length})</h3>`;
    const intKv = document.createElement('div');
    intKv.className = 'detail-kv-grid';
    for (const interception of route.interceptions) {
      intKv.append(
        kv(`(${interception.convention}) → ${interception.targetPath}`, `${interception.page}${interception.slotName ? ` [@${interception.slotName}]` : ''}`)
      );
    }
    intSection.append(intKv);
    wrap.append(intSection);
  }

  // Query Parameters & Active Search Params
  const searchParams = new URLSearchParams(location.search);
  const paramEntries: Array<[string, string]> = [];
  searchParams.forEach((value, key) => {
    paramEntries.push([key, value]);
  });
  if (paramEntries.length > 0) {
    const querySection = document.createElement('div');
    querySection.className = 'route-section';
    querySection.innerHTML = `<h3 class="route-section-title">Active URL Query Parameters (${paramEntries.length})</h3>`;
    const queryKv = document.createElement('div');
    queryKv.className = 'detail-kv-grid';
    for (const [k, v] of paramEntries) {
      queryKv.append(kv(`?${k}`, `"${v}"`));
    }
    querySection.append(queryKv);
    wrap.append(querySection);
  }

  // Declared Route Queries & Actions
  const dataSection = document.createElement('div');
  dataSection.className = 'route-section';
  dataSection.innerHTML = `<h3 class="route-section-title">Route Data Operations</h3>`;
  const dataKv = document.createElement('div');
  dataKv.className = 'detail-kv-grid';
  dataKv.append(
    kv('Queries', route.queries.length ? route.queries.map((q) => `${q.name} (${q.side})`).join(', ') : 'none'),
    kv('Actions', route.actions.length ? route.actions.map((a) => `${a.name} (${a.side})`).join(', ') : 'none')
  );
  dataSection.append(dataKv);
  wrap.append(dataSection);

  wrap.append(jsonBlock('Declared Route Metadata', route.metadata));
  return wrap;
}

export function seoPanel(seo: ReturnType<typeof inspectSEO>): HTMLElement {
  const wrap = section('SEO, Open Graph & Social Sharing');

  const titleLength = seo.title.length;
  const descLength = seo.description?.length ?? 0;
  const ogCount = Object.keys(seo.openGraph).length;

  const cards = document.createElement('div');
  cards.className = 'cards';
  cards.append(
    statCard('Document Title', titleLength > 0 ? `${titleLength} chars` : 'Missing', titleLength >= 30 && titleLength <= 60 ? 'optimal length (30-60)' : titleLength === 0 ? 'title tag missing' : titleLength < 30 ? 'short title' : 'long title (>60 chars)', undefined, titleLength > 0 ? (titleLength <= 60 ? 'ok' : 'warn') : 'error'),
    statCard('Meta Description', descLength > 0 ? `${descLength} chars` : 'Missing', descLength >= 120 && descLength <= 160 ? 'optimal length (120-160)' : descLength === 0 ? 'description missing' : descLength < 120 ? 'short description' : 'long description (>160 chars)', undefined, descLength > 0 ? (descLength <= 160 ? 'ok' : 'warn') : 'warn'),
    statCard('Open Graph', `${ogCount} tags`, ogCount >= 4 ? 'rich card supported' : 'basic or partial tags', undefined, ogCount >= 4 ? 'ok' : 'warn'),
    statCard('Indexability', seo.robots ?? 'index, follow', seo.canonical ? 'canonical verified' : 'no canonical URL', undefined, 'ok')
  );
  wrap.append(cards);

  // 1. Google SERP Snippet Preview
  const serpSection = document.createElement('div');
  serpSection.className = 'seo-section';
  serpSection.innerHTML = `<h3 class="seo-section-title">Google Search Snippet Preview</h3>`;

  const serpCard = document.createElement('div');
  serpCard.className = 'serp-preview';
  const urlPath = location.pathname.replace(/^\//, '').split('/').filter(Boolean).join(' › ') || 'index';
  serpCard.innerHTML = `
    <div class="serp-header">
      <div class="serp-site-icon">${SVG_ICONS.globe}</div>
      <div class="serp-url">${escapeHtml(location.hostname)} › ${escapeHtml(urlPath)}</div>
    </div>
    <a class="serp-title" href="javascript:void(0)">${escapeHtml(seo.title || 'Untitled Document')}</a>
    <div class="serp-desc">${escapeHtml(seo.description || 'No description provided for this page. Search engines will extract random text from the document body. Add <meta name="description"> to control this snippet.')}</div>
  `;
  serpSection.append(serpCard);
  wrap.append(serpSection);

  // 2. Social Media Share Cards
  const socialSection = document.createElement('div');
  socialSection.className = 'seo-section';
  socialSection.innerHTML = `<h3 class="seo-section-title">Social Sharing Cards (Open Graph & Twitter)</h3>`;

  const socialGrid = document.createElement('div');
  socialGrid.className = 'social-preview-grid';

  // Open Graph Card
  const ogCard = document.createElement('div');
  ogCard.className = 'social-card';
  const ogImg = seo.openGraph['og:image'];
  ogCard.innerHTML = `
    <div class="social-card-badge">Facebook / LinkedIn / Slack (Open Graph)</div>
    ${ogImg
      ? `<div class="social-card-img"><img src="${escapeHtml(ogImg)}" alt="OG Preview" style="width:100%;height:130px;object-fit:cover;" /></div>`
      : `<div class="social-card-img-placeholder"><span>No og:image detected</span></div>`}
    <div class="social-card-body">
      <div class="social-card-domain">${escapeHtml(seo.openGraph['og:site_name'] || location.hostname)}</div>
      <div class="social-card-title">${escapeHtml(seo.openGraph['og:title'] || seo.title || 'No Title')}</div>
      <div class="social-card-desc">${escapeHtml(seo.openGraph['og:description'] || seo.description || 'No Description')}</div>
    </div>
  `;

  // Twitter Card
  const twitterCard = document.createElement('div');
  twitterCard.className = 'social-card';
  const twHandle = seo.twitter['twitter:site'] || seo.twitter['twitter:creator'] || '@account';
  twitterCard.innerHTML = `
    <div class="social-card-badge">Twitter / X Card (${escapeHtml(seo.twitter['twitter:card'] || 'summary')})</div>
    <div class="social-card-img-placeholder"><span>${escapeHtml(twHandle)}</span></div>
    <div class="social-card-body">
      <div class="social-card-domain">x.com · ${escapeHtml(twHandle)}</div>
      <div class="social-card-title">${escapeHtml(seo.twitter['twitter:title'] || seo.title || 'No Title')}</div>
      <div class="social-card-desc">${escapeHtml(seo.twitter['twitter:description'] || seo.description || 'No Description')}</div>
    </div>
  `;

  socialGrid.append(ogCard, twitterCard);
  socialSection.append(socialGrid);
  wrap.append(socialSection);

  // 3. Health & Audit Checklist
  const auditSection = document.createElement('div');
  auditSection.className = 'seo-section';
  auditSection.innerHTML = `<h3 class="seo-section-title">SEO Compliance Checklist</h3>`;

  const checklist = document.createElement('div');
  checklist.className = 'audit-checklist';

  const checkItems: Array<{ label: string; passed: boolean; status: string; detail: string }> = [
    {
      label: 'Document Title',
      passed: titleLength >= 10 && titleLength <= 70,
      status: titleLength >= 30 && titleLength <= 60 ? 'Optimal' : titleLength > 0 ? 'Acceptable' : 'Missing',
      detail: `${titleLength} characters: "${seo.title || '<empty>'}"`
    },
    {
      label: 'Meta Description',
      passed: descLength >= 50 && descLength <= 165,
      status: descLength >= 120 && descLength <= 160 ? 'Optimal' : descLength > 0 ? 'Acceptable' : 'Missing',
      detail: seo.description ? `${descLength} characters: "${truncate(seo.description, 60)}"` : 'Missing meta description'
    },
    {
      label: 'Canonical Link',
      passed: Boolean(seo.canonical),
      status: seo.canonical ? 'Configured' : 'Missing',
      detail: seo.canonical ? seo.canonical : 'Missing <link rel="canonical">'
    },
    {
      label: 'Robots Directives',
      passed: !seo.robots?.includes('noindex'),
      status: seo.robots ? seo.robots : 'Default (index, follow)',
      detail: seo.robots ? `robots content: "${seo.robots}"` : 'Default search engine indexing allowed'
    },
    {
      label: 'Document Language',
      passed: Boolean(seo.language),
      status: seo.language ? `lang="${seo.language}"` : 'Missing',
      detail: seo.language ? `HTML document language is set to "${seo.language}"` : 'Missing lang attribute on <html> element'
    },
    {
      label: 'Open Graph Coverage',
      passed: ogCount >= 3,
      status: `${ogCount} tags`,
      detail: ogCount >= 3 ? 'Title, description and site configured' : 'Recommend defining og:title, og:description, og:image'
    }
  ];

  for (const item of checkItems) {
    const el = document.createElement('div');
    el.className = 'audit-item';
    el.innerHTML = `
      <div class="audit-item-left">
        <span class="audit-icon status-${item.passed ? 'ok' : 'warn'}">${item.passed ? SVG_ICONS.check : SVG_ICONS.alertTriangle}</span>
        <div>
          <strong>${escapeHtml(item.label)}</strong>
          <span class="audit-detail">${escapeHtml(item.detail)}</span>
        </div>
      </div>
      <span class="badge ${item.passed ? 'ok' : 'warn'}">${escapeHtml(item.status)}</span>
    `;
    checklist.appendChild(el);
  }

  auditSection.append(checklist);
  wrap.append(auditSection);

  // 4. Raw Metadata Inspector
  wrap.append(jsonBlock('Raw Resolved SEO Snapshot', seo));

  return wrap;
}

export function hydrationPanel(
  snapshot: ReturnType<DevtoolsBridge['snapshot']>,
  manifest: DevtoolsApplicationManifest | undefined,
  highlightTarget: (target: HTMLElement | undefined) => void
): HTMLElement {
  const hydration = inspectHydration(manifest);
  const wrap = section('Hydration & Island Architecture');
  const startupMs = latestMetric(snapshot, 'hydration.startup');
  const islandsMs = latestMetric(snapshot, 'hydration.islands');

  const cards = document.createElement('div');
  cards.className = 'cards';
  cards.append(
    statCard('Startup Cost', startupMs === undefined ? 'Pending' : `${startupMs.toFixed(2)} ms`, startupMs === undefined ? 'waiting for measurement' : startupMs < 20 ? 'fast bootstrap (<20ms)' : 'bootstrap overhead', undefined, startupMs !== undefined && startupMs < 20 ? 'ok' : undefined),
    statCard('Islands Hydration', islandsMs === undefined ? '0 ms' : `${islandsMs.toFixed(2)} ms`, islandsMs === undefined ? 'no island activation' : 'client execution cost', undefined, 'ok'),
    statCard('Interactive Code', formatBytes(hydration.estimatedInteractiveSourceBytes), `${hydration.interactiveComponents} interactive modules`, undefined, 'ok'),
    statCard('Active Islands', String(hydration.islands.length), `${hydration.externalIslands.length} external adapter islands`, undefined, hydration.islands.length > 0 ? 'ok' : undefined)
  );
  wrap.append(cards);

  wrap.append(kv('Hydration Mode', hydration.mode));
  wrap.append(kv('SSR Route Root', hydration.ssrRoute ?? 'not marked'));

  if (hydration.islands.length > 0) {
    const islandSection = document.createElement('div');
    islandSection.className = 'route-section';
    islandSection.innerHTML = `<h3 class="route-section-title">Mounted Client Islands (${hydration.islands.length})</h3>`;
    const islandList = document.createElement('div');
    islandList.className = 'bundle-list';
    for (const island of hydration.islands) {
      const card = document.createElement('div');
      card.className = 'bundle-card';
      const modId = typeof island['moduleId'] === 'string' ? island['moduleId'] : 'Island';
      card.innerHTML = `
        <div class="bundle-card-header">
          <strong>${escapeHtml(modId)}</strong>
          <span class="badge ok">${escapeHtml(String(island['strategy'] ?? 'client:load'))}</span>
        </div>
      `;
      const islandId = typeof island['id'] === 'string' ? island['id'] : undefined;
      if (islandId) {
        const locateBtn = document.createElement('button');
        locateBtn.type = 'button';
        locateBtn.className = 'btn-locate';
        locateBtn.innerHTML = `${SVG_ICONS.locate} <span>Highlight Island</span>`;
        locateBtn.addEventListener('click', () => {
          const el = document.getElementById(islandId) ?? document.querySelector<HTMLElement>(`[data-vx-island="${cssEscape(islandId)}"]`);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            highlightTarget(el);
            setTimeout(() => highlightTarget(undefined), 2000);
          }
        });
        card.appendChild(locateBtn);
      }
      islandList.appendChild(card);
    }
    islandSection.append(islandList);
    wrap.append(islandSection);
  }

  if (hydration.externalIslands.length) wrap.append(jsonBlock('External Framework Islands', hydration.externalIslands));
  if (hydration.islands.length) wrap.append(jsonBlock('Hydration Island State', hydration.islands));
  return wrap;
}

export function externalFrameworkPanel(snapshot: ReturnType<DevtoolsBridge['snapshot']>, manifest: DevtoolsApplicationManifest | undefined): HTMLElement {
  const external = inspectExternalFramework(manifest, snapshot);
  const wrap = section('External Framework Integration');
  const cards = document.createElement('div');
  cards.className = 'cards';
  cards.append(
    statCard('Integration', external.integration.mode === 'active' ? external.integration.adapterId ?? 'Active' : 'None', external.integration.integrationVersion ? `VX integration ${external.integration.integrationVersion}` : 'Pure VX'),
    statCard('Islands', String(external.counts.total), `${external.counts.hydrated} hydrated · ${external.counts.lazy} lazy`),
    statCard('Server-only', String(external.counts.serverOnly), 'SSR without client activation'),
    statCard('Hydration cost', external.hydration.samples ? `${external.hydration.totalMs.toFixed(2)} ms` : '0 ms', external.hydration.samples ? `${external.hydration.averageMs.toFixed(2)} ms avg · ${external.hydration.maxMs.toFixed(2)} ms max` : 'no hydrated sample'),
    statCard('Mounted', String(external.counts.mounted), 'client-created active islands'),
    statCard('Errors', String(external.counts.errors + external.diagnostics.filter((entry) => entry.severity === 'error').length), 'adapter + boundary diagnostics', undefined, external.counts.errors > 0 ? 'error' : 'ok')
  );
  wrap.append(cards);
  wrap.append(kv('Adapter ID', external.integration.adapterId ?? 'None'));
  wrap.append(kv('Integration version', external.integration.integrationVersion ?? 'n/a'));
  wrap.append(kv('Adapter ABI', external.integration.adapterAbiVersion === undefined ? 'n/a' : String(external.integration.adapterAbiVersion)));
  wrap.append(kv('Owned extensions', external.integration.extensions.join(', ') || 'none'));
  if (external.islands.length) wrap.append(jsonBlock('External islands', external.islands));
  else wrap.append(empty(external.integration.mode === 'none' ? 'Pure VX has no active external framework integration.' : 'No External Islands are active on the current document.'));
  if (external.diagnostics.length) wrap.append(jsonBlock('Adapter diagnostics', external.diagnostics));
  else wrap.append(empty('No External Framework diagnostics have been reported.'));
  return wrap;
}

export function visualPanel(manifest: DevtoolsApplicationManifest | undefined, element: HTMLElement | undefined, togglePicker: () => void): HTMLElement {
  const wrap = section('DOM · Visual · CSS · .vx Source');
  const sourceId = element?.dataset['vxSource'];
  wrap.append(actionRow(button('Pick element on page', togglePicker), text(element ? `Selected ${sourceId ?? element.localName}` : 'Select a VX DOM node', 'muted')));
  if (!element) {
    wrap.append(empty('Use "Pick element on page" or click a component in the tree to inspect details.'));
    return wrap;
  }
  const mapped = sourceId ? sourceIndex(manifest).get(sourceId) : undefined;
  if (!element.isConnected) {
    wrap.append(empty('Selected source is not currently mounted in the active DOM.'));
    return wrap;
  }
  wrap.append(kv('DOM Node', `<${element.localName}> · widget:${element.dataset['vxWidget'] ?? 'custom'} · role:${element.dataset['vxRole'] ?? 'none'} · layout:${element.dataset['vxLayout'] ?? 'none'}`));
  if (mapped) wrap.append(kv('.vx Source', `${mapped.source.file}:${mapped.source.start.line}:${mapped.source.start.column}`));
  const tokens = resolvedVisualTokens(element);
  wrap.append(jsonBlock('Resolved VX tokens', Object.keys(tokens).length ? tokens : { info: 'No --vx-* computed tokens on this element.' }));
  const css = matchedCSSRules(element).filter((rule) => rule.selector.includes('vx-') || rule.declarations.some((entry) => entry.value.includes('var(--vx-')));
  wrap.append(jsonBlock('Matched VX CSS', css.length ? css : [{ info: 'No VX-specific matching stylesheet rule found.' }]));
  return wrap;
}
