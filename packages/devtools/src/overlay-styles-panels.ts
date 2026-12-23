import { OVERLAY_CSS_BASE } from './overlay-styles-base.js';
import { OVERLAY_CSS_COMPONENTS } from './overlay-styles-components.js';

export const OVERLAY_CSS_PANELS = `
.bundle-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 6px 14px;
  padding: 10px 0;
  border-bottom: 1px solid #141e2a;
}
.bundle-row .muted {
  grid-column: 1 / 3;
}
.reactive-row {
  display: grid;
  grid-template-columns: auto auto 1fr;
  gap: 8px;
  align-items: center;
  padding: 10px;
  border-bottom: 1px solid #141d27;
}
.reactive-row > .muted {
  grid-column: 1 / 4;
}
.reactive-row > .json {
  grid-column: 1 / 4;
  width: 100%;
}
.entry.nested {
  margin: 6px 10px;
}

/* Element Picker Highlight */
.picker-outline {
  position: fixed;
  pointer-events: none;
  box-sizing: border-box;
  border: 2px solid #38bdf8;
  background: rgba(56, 189, 248, 0.18);
  border-radius: 4px;
  z-index: 2147483646;
  box-shadow: 0 0 14px rgba(56, 189, 248, 0.5);
  transition: all 0.05s ease-out;
}
.picker-tag {
  position: absolute;
  top: -24px;
  left: 0;
  background: #0284c7;
  color: #ffffff;
  font: 11px/1.2 ui-monospace, monospace;
  padding: 2px 7px;
  border-radius: 4px;
  white-space: nowrap;
  pointer-events: none;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
}

.pwa-cards {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.pwa-cache-groups, .pwa-why {
  margin-top: 16px;
  border-top: 1px solid #1e2b3b;
  padding-top: 14px;
}
.pwa-cache-groups h3, .pwa-why h3 {
  font-size: 12.5px;
  margin: 0 0 10px;
  color: #f1f5f9;
}
.pwa-cache-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 70px 90px auto;
  gap: 8px;
  align-items: center;
  padding: 8px 0;
  border-bottom: 1px solid #141e2a;
}
.pwa-resource-select {
  width: 100%;
  font: inherit;
  color: #f1f5f9;
  background: #0f1621;
  border: 1px solid #1e2b3b;
  border-radius: 7px;
  padding: 7px 10px;
  margin-bottom: 10px;
}
.pwa-reason {
  border: 1px solid #1e2b3b;
  border-radius: 8px;
  padding: 0 12px;
  background: #0f1621;
}
.pwa-reason .kv:last-child {
  border-bottom: 0;
}

/* Enterprise Panels Toolbars & Search */
.panel-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
  flex-wrap: wrap;
}
.filter-pills {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.filter-pill {
  font: inherit;
  font-size: 11px;
  font-weight: 500;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid #1e2b3b;
  background: #0f1621;
  color: #94a3b8;
  cursor: pointer;
  transition: all 0.15s ease;
}
.filter-pill:hover {
  border-color: #38bdf8;
  color: #f1f5f9;
}
.filter-pill.active {
  background: #0284c7;
  border-color: #38bdf8;
  color: #ffffff;
}
.search-box {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 200px;
}
.search-icon {
  position: absolute;
  left: 8px;
  color: #64748b;
  display: flex;
  align-items: center;
  pointer-events: none;
}
.search-input {
  width: 100%;
  height: 30px;
  background: #0b1118;
  border: 1px solid #1e2b3b;
  border-radius: 6px;
  padding: 0 10px 0 28px;
  color: #f1f5f9;
  font-size: 11.5px;
  outline: none;
  transition: border-color 0.15s ease;
}
.search-input:focus {
  border-color: #38bdf8;
}

/* Reactivity Graph */
.reactivity-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.reactive-card {
  border: 1px solid #1e2b3b;
  border-radius: 8px;
  background: #0f1621;
  padding: 12px;
}
.reactive-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.reactive-card-left {
  display: flex;
  align-items: center;
  gap: 8px;
}
.reactive-entity-name {
  font-size: 12.5px;
  color: #f8fafc;
  font-family: ui-monospace, monospace;
}
.reactive-flow-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  padding: 6px 8px;
  background: #090e15;
  border-radius: 6px;
  margin-bottom: 6px;
  flex-wrap: wrap;
}
.flow-label {
  color: #64748b;
  font-weight: 600;
}
.flow-deps {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.flow-pill {
  padding: 2px 6px;
  border-radius: 4px;
  background: #192637;
  color: #7dd3fc;
  font-size: 10.5px;
  font-family: ui-monospace, monospace;
}
.flow-pill.active {
  background: #0369a1;
  color: #ffffff;
  font-weight: 600;
}
.flow-arrow {
  color: #38bdf8;
  font-weight: bold;
}
.flow-plus {
  color: #64748b;
  font-size: 10px;
}
.flow-sub {
  color: #94a3b8;
}

/* SEO & Social Cards */
.seo-section {
  margin-top: 18px;
  border-top: 1px solid #182330;
  padding-top: 14px;
}
.seo-section-title {
  font-size: 12.5px;
  color: #f1f5f9;
  margin: 0 0 10px;
  display: flex;
  align-items: center;
  gap: 7px;
}
.serp-preview {
  background: #ffffff;
  color: #202124;
  border-radius: 8px;
  padding: 12px 14px;
  margin-bottom: 12px;
  font-family: arial, sans-serif;
  box-shadow: 0 1px 4px rgba(0,0,0,0.25);
}
.serp-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 3px;
  font-size: 11.5px;
}
.serp-site-icon {
  font-size: 11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #1a0dab;
}
.serp-url {
  font-size: 11.5px;
  color: #4d5156;
}
.serp-title {
  font-size: 15px;
  color: #1a0dab;
  font-weight: 400;
  line-height: 1.3;
  margin-bottom: 4px;
  display: block;
  text-decoration: none;
}
.serp-title:hover {
  text-decoration: underline;
}
.serp-desc {
  font-size: 12.5px;
  color: #4d5156;
  line-height: 1.38;
}
.social-preview-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}
.social-card {
  border: 1px solid #1e2b3b;
  border-radius: 8px;
  overflow: hidden;
  background: #0f1621;
}
.social-card-badge {
  padding: 6px 10px;
  background: #141f2e;
  border-bottom: 1px solid #1e2b3b;
  font-size: 10.5px;
  font-weight: 600;
  color: #38bdf8;
}
.social-card-img-placeholder {
  height: 110px;
  background: linear-gradient(135deg, #091e3a 0%, #152e4d 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #7dd3fc;
  font-size: 11.5px;
  font-weight: 500;
}
.social-card-body {
  padding: 10px 12px;
}
.social-card-domain {
  font-size: 10px;
  text-transform: uppercase;
  color: #64748b;
  font-weight: 700;
  margin-bottom: 3px;
}
.social-card-title {
  font-size: 12.5px;
  font-weight: 700;
  color: #f8fafc;
  margin-bottom: 3px;
  line-height: 1.3;
}
.social-card-desc {
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.audit-checklist {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-bottom: 14px;
}
.audit-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  background: #0f1621;
  border: 1px solid #1e2b3b;
  border-radius: 7px;
  font-size: 11.5px;
}
.audit-item-left {
  display: flex;
  align-items: center;
  gap: 9px;
}
.audit-icon {
  font-size: 13px;
  display: inline-flex;
  align-items: center;
}
.audit-icon.status-ok {
  color: #34d399;
}
.audit-icon.status-warn {
  color: #fbbf24;
}
.audit-detail {
  display: block;
  font-size: 10.5px;
  color: #94a3b8;
  margin-top: 1px;
}

/* Route & Layout Pipeline */
.route-hero-card {
  padding: 12px 14px;
  background: #0f1621;
  border: 1px solid #1e2b3b;
  border-radius: 8px;
  margin-bottom: 14px;
}
.route-hero-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}
.route-hero-pattern {
  font-size: 14px;
  font-weight: 700;
  color: #f8fafc;
  font-family: ui-monospace, monospace;
}
.route-hero-url {
  font-size: 11px;
  color: #94a3b8;
}
.route-hero-url code {
  color: #7dd3fc;
}
.route-section {
  margin-top: 16px;
  border-top: 1px solid #182330;
  padding-top: 12px;
}
.route-section-title {
  font-size: 12.5px;
  color: #f1f5f9;
  margin: 0 0 10px;
}
.pipeline-container {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 10px 12px;
  background: #0f1621;
  border: 1px solid #1e2b3b;
  border-radius: 8px;
  margin-bottom: 14px;
}
.pipeline-step {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 9px;
  background: #192637;
  border: 1px solid #2a3d54;
  border-radius: 6px;
  font-size: 11px;
  color: #7dd3fc;
}
.pipeline-step.page-step {
  background: #064e3b;
  border-color: #059669;
  color: #a7f3d0;
}
.pipeline-arrow {
  color: #64748b;
  font-size: 11px;
}

/* Bundle Footprint */
.bundle-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.bundle-card {
  padding: 10px 12px;
  background: #0f1621;
  border: 1px solid #1e2b3b;
  border-radius: 8px;
}
.bundle-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}
.bundle-file-name {
  font-size: 12px;
  color: #f8fafc;
  font-family: ui-monospace, monospace;
  margin-right: 8px;
}
.bundle-size-text {
  font-size: 11px;
  display: flex;
  align-items: center;
  gap: 5px;
}
.bundle-bar-track {
  width: 100%;
  height: 5px;
  background: #141e2a;
  border-radius: 3px;
  overflow: hidden;
  margin-bottom: 6px;
}
.bundle-bar-fill {
  height: 100%;
  background: linear-gradient(90deg, #0284c7, #38bdf8);
  border-radius: 3px;
}
.bundle-sub-info {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 10.5px;
  color: #94a3b8;
  margin-bottom: 6px;
}
.bundle-sub-info strong {
  color: #cbd5e1;
}
.bundle-reasons {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.bundle-reason-pill {
  padding: 2px 6px;
  border-radius: 4px;
  background: #141e2a;
  color: #94a3b8;
  font-size: 10px;
}

/* Accessibility & Problems Cards */
.a11y-list, .problems-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.a11y-card {
  border: 1px solid #4c0519;
  border-radius: 8px;
  background: #170b10;
  padding: 10px 12px;
}
.a11y-card.warning {
  border-color: #78350f;
  background: #191207;
}
.a11y-card-top, .problem-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}
.a11y-card-title {
  display: flex;
  align-items: center;
  gap: 8px;
}
.a11y-card-msg, .problem-message {
  font-size: 11.5px;
  color: #f1f5f9;
  line-height: 1.4;
  margin-bottom: 6px;
}
.a11y-card-meta, .problem-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 10.5px;
  color: #94a3b8;
}
.btn-locate {
  font: inherit;
  font-size: 10.5px;
  font-weight: 500;
  padding: 3px 8px;
  border-radius: 5px;
  background: #192637;
  border: 1px solid #2a3d54;
  color: #38bdf8;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  transition: all 0.15s ease;
}
.btn-locate:hover {
  background: #0284c7;
  border-color: #38bdf8;
  color: #ffffff;
}

@keyframes pulse {
  50% { opacity: .4; }
}
@keyframes slideDown {
  from { transform: translate(-50%, -10px); opacity: 0; }
  to { transform: translate(-50%, 0); opacity: 1; }
}

/* Responsive adjustments */
@media (max-width: 820px) {
  .cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .quick-actions-grid {
    grid-template-columns: 1fr;
  }
  .tabs {
    width: 60px;
    padding: 8px 4px;
  }
  .nav-category-header, .nav-label, .nav-badge {
    display: none;
  }
  .nav-item {
    justify-content: center;
    padding: 9px;
  }
  .panel {
    right: -8px;
  }
  .kv {
    grid-template-columns: 120px 1fr;
  }
  .components-split {
    flex-direction: column;
    height: auto;
  }
  .components-tree-panel {
    min-height: 240px;
  }
}
`;

export const OVERLAY_CSS = OVERLAY_CSS_BASE + '\n' + OVERLAY_CSS_COMPONENTS + '\n' + OVERLAY_CSS_PANELS;
