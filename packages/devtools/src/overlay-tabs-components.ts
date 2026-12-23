import type { DevtoolsApplicationManifest, DevtoolsBridge, DevtoolsEntity } from './index.js';
import { componentInclusionReasons, inspectMountedDOM, matchedCSSRules, resolvedVisualTokens, type DOMInspectorNode, type MountedDOMNode } from './inspector.js';
import { SVG_ICONS, empty, escapeHtml, formatBytes, isRecord, jsonBlock, kv, section, statCard, truncate } from './overlay-ui.js';

export interface NodePresentation {
  type: 'component' | 'widget' | 'dom';
  typeName: string;
  badgeClass: string;
  name: string;
  role?: string | undefined;
  preview?: string | undefined;
  fileName?: string | undefined;
  line?: number | undefined;
}

export function getNodePresentation(node: DOMInspectorNode): NodePresentation {
  const isWidget = Boolean(node.widget);
  const fileName = node.source ? node.source.file.split('/').pop() : undefined;
  const line = node.source?.start.line;
  const role = node.semanticRole ? `@${node.semanticRole}` : (node.layoutRole ? `@${node.layoutRole}` : undefined);
  const preview = node.text ? `"${truncate(node.text, 20)}"` : undefined;

  if (isWidget) {
    return {
      type: 'widget',
      typeName: node.widget!,
      badgeClass: 'widget',
      name: node.widget!,
      role,
      preview,
      fileName,
      line
    };
  }

  if (node.component && (!node.widget || node.depth <= 1)) {
    return {
      type: 'component',
      typeName: 'Component',
      badgeClass: 'comp',
      name: `<${node.component.name}>`,
      role,
      preview,
      fileName,
      line
    };
  }

  return {
    type: 'dom',
    typeName: `<${node.tag}>`,
    badgeClass: 'dom',
    name: `<${node.tag}>`,
    role,
    preview,
    fileName,
    line
  };
}

export function components(
  manifest: DevtoolsApplicationManifest | undefined,
  snapshot: ReturnType<DevtoolsBridge['snapshot']>,
  selectedNodeId: string | undefined,
  viewMode: 'tree' | 'modules',
  searchQuery: string,
  onSelectNode: (entry: MountedDOMNode) => void,
  onChangeMode: (mode: 'tree' | 'modules') => void,
  onSearch: (query: string) => void,
  togglePicker: () => void,
  highlightTarget: (target: HTMLElement | undefined) => void
): HTMLElement {
  const container = document.createElement('div');
  container.className = 'components-view';

  // 1. Toolbar
  const toolbar = document.createElement('div');
  toolbar.className = 'components-toolbar';

  const segControl = document.createElement('div');
  segControl.className = 'components-segmented-control';

  const treeBtn = document.createElement('button');
  treeBtn.type = 'button';
  treeBtn.className = `segmented-btn ${viewMode === 'tree' ? 'active' : ''}`;
  treeBtn.innerHTML = `${SVG_ICONS.components} <span>Live Hierarchy Tree</span>`;
  treeBtn.addEventListener('click', () => onChangeMode('tree'));

  const modBtn = document.createElement('button');
  modBtn.type = 'button';
  modBtn.className = `segmented-btn ${viewMode === 'modules' ? 'active' : ''}`;
  modBtn.innerHTML = `${SVG_ICONS.bundle} <span>Compiled .vx Modules (${manifest?.components.length ?? 0})</span>`;
  modBtn.addEventListener('click', () => onChangeMode('modules'));

  segControl.append(treeBtn, modBtn);

  // Search input
  const searchBox = document.createElement('div');
  searchBox.className = 'components-search-box';
  searchBox.innerHTML = `<span class="components-search-icon">${SVG_ICONS.search}</span>`;
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'components-search-input';
  searchInput.placeholder = viewMode === 'tree' ? 'Filter by widget name or role (e.g. Text, Button, @panelLabel)...' : 'Filter compiled .vx modules...';
  searchInput.value = searchQuery;
  searchInput.addEventListener('input', () => onSearch(searchInput.value));
  searchBox.appendChild(searchInput);

  // Quick Action
  const inspectBtn = document.createElement('button');
  inspectBtn.type = 'button';
  inspectBtn.className = 'components-action-btn';
  inspectBtn.innerHTML = `${SVG_ICONS.target} <span>Inspect on Page</span>`;
  inspectBtn.addEventListener('click', togglePicker);

  toolbar.append(segControl, searchBox, inspectBtn);
  container.appendChild(toolbar);

  // 2. View modes
  if (viewMode === 'modules') {
    container.appendChild(
      renderModulesGraph(manifest, searchQuery, (componentName) => {
        onSearch(componentName);
        onChangeMode('tree');
      })
    );
    return container;
  }

  // 3. Tree Split View
  const mounted = inspectMountedDOM(document, manifest);
  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? mounted.filter(({ node: n }) => {
        const pres = getNodePresentation(n);
        return (
          pres.name.toLowerCase().includes(q) ||
          (pres.role && pres.role.toLowerCase().includes(q)) ||
          (pres.preview && pres.preview.toLowerCase().includes(q)) ||
          (pres.fileName && pres.fileName.toLowerCase().includes(q)) ||
          n.tag.toLowerCase().includes(q)
        );
      })
    : mounted;

  const activeNode = filtered.find(({ node }) => node.id === selectedNodeId) ?? filtered[0];

  const split = document.createElement('div');
  split.className = 'components-split';

  // Left Pane: Tree
  const treePanel = document.createElement('div');
  treePanel.className = 'components-tree-panel';

  const treeHeader = document.createElement('div');
  treeHeader.className = 'panel-pane-header';
  treeHeader.innerHTML = `
    <span>Page Elements & Widgets (${filtered.length})</span>
    <span class="muted">${q ? `Filtering "${escapeHtml(q)}"` : 'Live tree order'}</span>
  `;
  treePanel.appendChild(treeHeader);

  const treeList = document.createElement('div');
  treeList.className = 'components-tree-list';

  if (!filtered.length) {
    treeList.appendChild(empty(q ? `No widgets match "${q}".` : 'No mounted VX components detected on this page.'));
  } else {
    for (const entry of filtered) {
      const { node, element } = entry;
      const pres = getNodePresentation(node);
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `tree-row ${entry === activeNode ? 'selected' : ''}`;
      row.dataset['nodeId'] = node.id;
      row.style.setProperty('--depth', String(Math.min(node.depth, 16)));

      const typePill = document.createElement('span');
      typePill.className = `node-pill ${pres.badgeClass}`;
      typePill.textContent = pres.typeName;

      const label = document.createElement('strong');
      label.className = 'tree-node-name';
      label.textContent = pres.name;

      row.append(typePill, label);

      if (pres.role) {
        const roleSpan = document.createElement('span');
        roleSpan.className = 'tree-node-role';
        roleSpan.textContent = pres.role;
        row.appendChild(roleSpan);
      }

      if (pres.preview) {
        const previewSpan = document.createElement('span');
        previewSpan.className = 'tree-node-preview';
        previewSpan.textContent = pres.preview;
        row.appendChild(previewSpan);
      }

      if (pres.fileName) {
        const fileBadge = document.createElement('span');
        fileBadge.className = 'tree-node-file';
        fileBadge.textContent = `${pres.fileName}${pres.line ? `:${pres.line}` : ''}`;
        row.appendChild(fileBadge);
      }

      row.addEventListener('click', () => {
        onSelectNode(entry);
      });
      row.addEventListener('mouseenter', () => {
        if (element) highlightTarget(element);
      });
      row.addEventListener('mouseleave', () => {
        highlightTarget(undefined);
      });

      treeList.appendChild(row);
    }
  }
  treePanel.appendChild(treeList);
  split.appendChild(treePanel);

  // Right Pane: Detail
  const detailPanel = document.createElement('div');
  detailPanel.className = 'components-detail-panel';
  detailPanel.appendChild(renderComponentDetail(activeNode, manifest, snapshot, highlightTarget));
  split.appendChild(detailPanel);

  container.appendChild(split);
  return container;
}

export function renderComponentDetail(
  entry: MountedDOMNode | undefined,
  manifest: DevtoolsApplicationManifest | undefined,
  snapshot: ReturnType<DevtoolsBridge['snapshot']>,
  highlightTarget: (target: HTMLElement | undefined) => void
): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'detail-container';

  if (!entry) {
    panel.innerHTML = `
      <div class="empty-detail">
        <div class="empty-icon">${SVG_ICONS.components}</div>
        <strong>No Item Selected</strong>
        <span>Click any widget or component in the hierarchy on the left to inspect its properties, state, tokens and source code.</span>
      </div>
    `;
    return panel;
  }

  const { node, element } = entry;
  const pres = getNodePresentation(node);

  // 1. Detail Header
  const header = document.createElement('div');
  header.className = 'detail-header';

  const titleRow = document.createElement('div');
  titleRow.className = 'detail-title-row';

  const title = document.createElement('h3');
  title.className = 'detail-title';
  title.textContent = `${pres.name} ${pres.role ? pres.role : ''}`;

  const badges = document.createElement('div');
  badges.className = 'detail-badges';
  badges.innerHTML = `
    <span class="badge ${pres.badgeClass}">${pres.type === 'widget' ? `Native Widget (${escapeHtml(pres.name)})` : pres.type === 'component' ? 'Component (.vx)' : 'DOM Element'}</span>
    <span class="badge">DOM: &lt;${escapeHtml(node.tag)}&gt;</span>
  `;
  titleRow.append(title, badges);

  const sub = document.createElement('div');
  sub.className = 'detail-sub';
  sub.textContent = node.source
    ? `Defined at: ${node.source.file}:${node.source.start.line}`
    : 'Root document node';

  const actions = document.createElement('div');
  actions.className = 'detail-actions';

  if (element) {
    const scrollBtn = document.createElement('button');
    scrollBtn.type = 'button';
    scrollBtn.className = 'btn-detail-action';
    scrollBtn.innerHTML = `${SVG_ICONS.eye} <span>Scroll to element</span>`;
    scrollBtn.addEventListener('click', () => {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      highlightTarget(element);
      setTimeout(() => highlightTarget(undefined), 1600);
    });
    actions.appendChild(scrollBtn);

    const highlightBtn = document.createElement('button');
    highlightBtn.type = 'button';
    highlightBtn.className = 'btn-detail-action';
    highlightBtn.innerHTML = `${SVG_ICONS.locate} <span>Highlight on screen</span>`;
    highlightBtn.addEventListener('click', () => {
      highlightTarget(element);
      setTimeout(() => highlightTarget(undefined), 2000);
    });
    actions.appendChild(highlightBtn);
  }

  header.append(titleRow, sub, actions);
  panel.appendChild(header);

  // 2. Explainer / Node Overview
  const explanationBox = document.createElement('div');
  explanationBox.className = 'detail-explainer';
  const desc = getWidgetDescription(node);
  explanationBox.innerHTML = `
    <div class="explainer-icon">${SVG_ICONS.info}</div>
    <div class="explainer-content">
      <strong>${escapeHtml(desc.title)}</strong>
      <span>${escapeHtml(desc.text)}</span>
    </div>
  `;
  panel.appendChild(explanationBox);

  // 3. Structural Attributes Section
  const attrSection = document.createElement('div');
  attrSection.className = 'detail-section';
  attrSection.innerHTML = `<h4 class="detail-section-title">Properties & Structure</h4>`;
  const attrKv = document.createElement('div');
  attrKv.className = 'detail-kv-grid';
  attrKv.append(
    kv('VX Widget', node.widget ?? '<none>'),
    kv('Semantic / Layout Role', node.semanticRole ? `@${node.semanticRole}` : (node.layoutRole ? `@${node.layoutRole}` : 'default')),
    kv('Generated DOM Tag', `<${node.tag}>`),
    kv('Execution State', node.state ?? 'idle')
  );
  if (node.text) attrKv.append(kv('Text Content', `"${node.text}"`));
  if (node.component) attrKv.append(kv('Parent Module', node.component.file));
  attrSection.appendChild(attrKv);
  panel.appendChild(attrSection);

  // 4. Live Reactive State Section
  const reactSection = document.createElement('div');
  reactSection.className = 'detail-section';
  reactSection.innerHTML = `<h4 class="detail-section-title">Reactive State (Signals & State)</h4>`;

  const relatedEntities = snapshot.entities.filter(
    (e) => (node.component && e.componentId === node.component.id) ||
           (node.component && e.id.includes(node.component.id)) ||
           (node.component && e.name.toLowerCase().includes(node.component.name.toLowerCase()))
  );

  if (relatedEntities.length > 0) {
    const entList = document.createElement('div');
    entList.className = 'detail-entities-list';
    for (const ent of relatedEntities) {
      const entRow = document.createElement('div');
      entRow.className = 'detail-entity-row';
      entRow.innerHTML = `
        <div class="ent-top">
          <span class="badge ${ent.category === 'state' ? 'primary' : 'ok'}">${ent.category}</span>
          <strong class="ent-name">${escapeHtml(ent.name)}</strong>
        </div>
      `;
      if (ent.value !== undefined) {
        entRow.appendChild(jsonBlock(`Value: ${ent.name}`, ent.value));
      }
      entList.appendChild(entRow);
    }
    reactSection.appendChild(entList);
  } else {
    reactSection.appendChild(empty('This node does not consume signals or reactive state directly.'));
  }
  panel.appendChild(reactSection);

  // 5. Resolved VX Tokens (--vx-*)
  if (element) {
    const tokens = resolvedVisualTokens(element);
    const tokenEntries = Object.entries(tokens);
    const tokenSection = document.createElement('div');
    tokenSection.className = 'detail-section';
    tokenSection.innerHTML = `<h4 class="detail-section-title">Design System Tokens (${tokenEntries.length})</h4>`;

    if (tokenEntries.length > 0) {
      const tokenTable = document.createElement('div');
      tokenTable.className = 'token-table';
      for (const [key, val] of tokenEntries) {
        const row = document.createElement('div');
        row.className = 'token-row';
        const isColor = val.startsWith('#') || val.startsWith('rgb');
        row.innerHTML = `
          <span class="token-key" title="${escapeHtml(key)}">${escapeHtml(key)}</span>
          <span class="token-val">
            ${isColor ? `<span class="color-swatch" style="background:${escapeHtml(val)}"></span>` : ''}
            <code>${escapeHtml(val)}</code>
          </span>
        `;
        tokenTable.appendChild(row);
      }
      tokenSection.appendChild(tokenTable);
    } else {
      tokenSection.appendChild(empty('No --vx-* computed tokens directly on this node (styles inherited from parent).'));
    }
    panel.appendChild(tokenSection);

    // 6. Matched CSS Rules
    const matched = matchedCSSRules(element).filter(
      (r) => r.selector.includes('vx') || r.declarations.some((d) => d.value.includes('--vx'))
    );
    if (matched.length > 0) {
      const cssSection = document.createElement('div');
      cssSection.className = 'detail-section';
      cssSection.innerHTML = `<h4 class="detail-section-title">Design System CSS Rules (${matched.length})</h4>`;
      cssSection.appendChild(jsonBlock('Applied Rules', matched));
      panel.appendChild(cssSection);
    }
  }

  // 7. Manifest Graph Reasons (if component)
  if (node.component && manifest) {
    const compMeta = manifest.components.find((c) => c.id === node.component?.id);
    if (compMeta) {
      const metaSection = document.createElement('div');
      metaSection.className = 'detail-section';
      metaSection.innerHTML = `<h4 class="detail-section-title">Module Build Information</h4>`;
      const metaKv = document.createElement('div');
      metaKv.className = 'detail-kv-grid';
      metaKv.append(
        kv('Source Size', formatBytes(compMeta.sourceBytes)),
        kv('CSS Size', formatBytes(compMeta.cssBytes)),
        kv('Dependencies', compMeta.dependencies.length ? compMeta.dependencies.join(', ') : 'none'),
        kv('Inclusion Reason', componentInclusionReasons(compMeta, manifest).join(' · ') || 'project root')
      );
      metaSection.appendChild(metaKv);
      panel.appendChild(metaSection);
    }
  }

  return panel;
}

function getWidgetDescription(node: DOMInspectorNode): { title: string; text: string } {
  if (node.widget === 'Text') {
    return {
      title: 'Native Widget: Text',
      text: `Typographic text rendering widget. Renders as <span> with responsive font scaling and design system styling.`
    };
  }
  if (node.widget === 'Button') {
    return {
      title: 'Native Widget: Button',
      text: `Interactive button control for clicks, event handlers and actions declared in the component #script block.`
    };
  }
  if (node.widget === 'View') {
    return {
      title: 'Native Widget: View',
      text: `Structural layout container. Renders with the VX layout engine (flexbox, grid and spacing insets).`
    };
  }
  if (node.widget === 'Title') {
    return {
      title: 'Native Widget: Title',
      text: `Accessible typographic heading widget mapped to <h1>-<h6> with automatic hierarchy management.`
    };
  }
  if (node.component) {
    return {
      title: `Application Component: <${node.component.name}>`,
      text: `User-defined .vx component file (${node.component.file}). Contains template markup, styles and business logic.`
    };
  }
  return {
    title: `DOM Element: <${node.tag}>`,
    text: `Underlying DOM element produced during compilation and runtime rendering.`
  };
}

function renderModulesGraph(
  manifest: DevtoolsApplicationManifest | undefined,
  searchQuery: string,
  onInspectInTree: (componentName: string) => void
): HTMLElement {
  const container = document.createElement('div');
  container.className = 'modules-view';

  if (!manifest?.components.length) {
    container.appendChild(empty('No compiled .vx components available in the development manifest.'));
    return container;
  }

  const q = searchQuery.trim().toLowerCase();
  const componentsList = q
    ? manifest.components.filter((c) => c.name.toLowerCase().includes(q) || c.file.toLowerCase().includes(q))
    : manifest.components;

  const grid = document.createElement('div');
  grid.className = 'modules-grid';

  for (const component of componentsList) {
    const card = document.createElement('div');
    card.className = 'module-card';

    const header = document.createElement('div');
    header.className = 'module-card-header';
    header.innerHTML = `
      <div>
        <strong class="module-card-name">${escapeHtml(component.name)}</strong>
        <span class="module-card-file">${escapeHtml(component.file)}</span>
      </div>
      <span class="badge ${component.interactive ? 'warn' : ''}">${component.interactive ? 'Interactive' : 'Static'}</span>
    `;

    const body = document.createElement('div');
    body.className = 'module-card-body';
    body.append(
      kv('Dependencies', component.dependencies.length ? component.dependencies.join(', ') : 'none'),
      kv('Source / CSS Size', `${formatBytes(component.sourceBytes)} / ${formatBytes(component.cssBytes)}`),
      kv('Inclusion Reason', componentInclusionReasons(component, manifest).join(' · ') || 'application root')
    );

    const footer = document.createElement('div');
    footer.className = 'module-card-footer';
    const inspectBtn = document.createElement('button');
    inspectBtn.type = 'button';
    inspectBtn.className = 'btn-detail-action';
    inspectBtn.innerHTML = `${SVG_ICONS.components} <span>View in Tree →</span>`;
    inspectBtn.addEventListener('click', () => onInspectInTree(component.name));
    footer.appendChild(inspectBtn);

    card.append(header, body, footer);
    grid.appendChild(card);
  }

  container.appendChild(grid);
  return container;
}

export function reactivityPanel(
  all: readonly DevtoolsEntity[],
  categoryFilter: 'all' | 'state' | 'derive' | 'effect',
  searchQuery: string,
  onFilterCategory: (cat: 'all' | 'state' | 'derive' | 'effect') => void,
  onSearch: (q: string) => void
): HTMLElement {
  const wrap = section('Signals & Reactive Dependency Graph');

  const reactiveNodes = all.filter((entity) => ['state', 'derive', 'effect'].includes(entity.category));
  const signalsCount = all.filter((e) => e.category === 'state').length;
  const derivationsCount = all.filter((e) => e.category === 'derive').length;
  const effectsCount = all.filter((e) => e.category === 'effect').length;

  let totalDeps = 0;
  for (const n of reactiveNodes) {
    if (isRecord(n.metadata) && Array.isArray(n.metadata['dependencies'])) {
      totalDeps += n.metadata['dependencies'].length;
    }
  }

  // Summary KPI Cards
  const cards = document.createElement('div');
  cards.className = 'cards';
  cards.append(
    statCard('Signals', String(signalsCount), 'primitive reactive sources', () => onFilterCategory('state'), signalsCount > 0 ? 'ok' : undefined),
    statCard('Derivations', String(derivationsCount), 'computed / memoized expressions', () => onFilterCategory('derive'), derivationsCount > 0 ? 'ok' : undefined),
    statCard('Effects', String(effectsCount), 'reactive observers & DOM sync', () => onFilterCategory('effect'), effectsCount > 0 ? 'ok' : undefined),
    statCard('Dependencies', String(totalDeps), 'captured dependency links', () => onFilterCategory('all'), totalDeps > 0 ? 'ok' : undefined)
  );
  wrap.append(cards);

  // Filter Toolbar (Pills + Search)
  const toolbar = document.createElement('div');
  toolbar.className = 'panel-toolbar';

  const filterGroup = document.createElement('div');
  filterGroup.className = 'filter-pills';

  const catOptions: Array<{ id: 'all' | 'state' | 'derive' | 'effect'; label: string; count: number }> = [
    { id: 'all', label: 'All', count: reactiveNodes.length },
    { id: 'state', label: 'Signals', count: signalsCount },
    { id: 'derive', label: 'Derivations', count: derivationsCount },
    { id: 'effect', label: 'Effects', count: effectsCount }
  ];

  for (const opt of catOptions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-pill ${categoryFilter === opt.id ? 'active' : ''}`;
    btn.textContent = `${opt.label} (${opt.count})`;
    btn.addEventListener('click', () => onFilterCategory(opt.id));
    filterGroup.appendChild(btn);
  }

  const searchBox = document.createElement('div');
  searchBox.className = 'search-box';
  searchBox.innerHTML = `<span class="search-icon">${SVG_ICONS.search}</span>`;
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'search-input reactivity-search-input';
  searchInput.placeholder = 'Filter signals by name or dependency...';
  searchInput.value = searchQuery;
  searchInput.addEventListener('input', () => onSearch(searchInput.value));
  searchBox.appendChild(searchInput);

  toolbar.append(filterGroup, searchBox);
  wrap.append(toolbar);

  const q = searchQuery.trim().toLowerCase();
  const filtered = reactiveNodes.filter((entity) => {
    if (categoryFilter !== 'all' && entity.category !== categoryFilter) return false;
    if (q) {
      const matchName = entity.name.toLowerCase().includes(q);
      const metadata = isRecord(entity.metadata) ? entity.metadata : {};
      const deps = Array.isArray(metadata['dependencies']) ? metadata['dependencies'].join(' ').toLowerCase() : '';
      return matchName || deps.includes(q);
    }
    return true;
  });

  if (!filtered.length) {
    wrap.append(empty(reactiveNodes.length === 0 ? 'No reactive signals, derivations, or effects are currently active in the runtime.' : 'No reactive entities match the current filter.'));
    return wrap;
  }

  const list = document.createElement('div');
  list.className = 'reactivity-list';

  for (const entity of filtered) {
    const card = document.createElement('div');
    card.className = 'reactive-card';

    const header = document.createElement('div');
    header.className = 'reactive-card-header';

    const left = document.createElement('div');
    left.className = 'reactive-card-left';
    const catClass = entity.category === 'state' ? 'primary' : entity.category === 'derive' ? 'ok' : 'warn';
    const catLabel = entity.category === 'state' ? 'Signal' : entity.category === 'derive' ? 'Computed' : 'Effect';
    left.innerHTML = `
      <span class="badge ${catClass}">${catLabel}</span>
      <strong class="reactive-entity-name">${escapeHtml(entity.name)}</strong>
      ${entity.status ? `<span class="badge ${entity.status === 'error' ? 'error' : ''}">${escapeHtml(entity.status)}</span>` : ''}
    `;

    header.append(left);

    const metadata = isRecord(entity.metadata) ? entity.metadata : {};
    const dependencies = Array.isArray(metadata['dependencies'])
      ? metadata['dependencies'].filter((value): value is string => typeof value === 'string')
      : [];

    const flowRow = document.createElement('div');
    flowRow.className = 'reactive-flow-row';
    if (dependencies.length > 0) {
      flowRow.innerHTML = `
        <span class="flow-label">Dependencies:</span>
        <div class="flow-deps">
          ${dependencies.map((d) => `<span class="flow-pill">${escapeHtml(d)}</span>`).join('<span class="flow-plus">+</span>')}
          <span class="flow-arrow">&rarr;</span>
          <span class="flow-pill active">${escapeHtml(entity.name)}</span>
        </div>
      `;
    } else if (entity.category === 'state') {
      flowRow.innerHTML = `<span class="flow-label">Source:</span> <span class="flow-sub">Root reactive signal source</span>`;
    } else {
      flowRow.innerHTML = `<span class="flow-label">Dependencies:</span> <span class="flow-sub">Dynamic dependency tracking active</span>`;
    }

    card.append(header, flowRow);

    if (entity.value !== undefined) {
      card.append(jsonBlock(`Value snapshot: ${entity.name}`, entity.value));
    }

    list.appendChild(card);
  }

  wrap.append(list);
  return wrap;
}
