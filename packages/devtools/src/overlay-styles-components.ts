export const OVERLAY_CSS_COMPONENTS = `
.diagnostics-preview-icon {
  display: inline-flex;
  align-items: center;
  color: #f43f5e;
}
.diagnostics-preview-link {
  font: inherit;
  background: transparent;
  border: 0;
  color: #38bdf8;
  font-size: 11px;
  cursor: pointer;
  padding: 0;
}
.diagnostics-preview-link:hover {
  text-decoration: underline;
}
.diagnostics-preview-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.diagnostics-preview-item {
  display: grid;
  grid-template-columns: auto auto 1fr;
  gap: 8px;
  align-items: center;
  background: #1c0e12;
  border: 1px solid #38151b;
  border-radius: 6px;
  padding: 7px 10px;
  font-size: 11px;
}
.diag-code {
  color: #fda4af;
  font-family: ui-monospace, monospace;
}
.diag-msg {
  color: #f1f5f9;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.diagnostics-empty {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  background: #091512;
  border: 1px solid #113628;
  border-radius: 10px;
  color: #6ee7b7;
  font-size: 11.5px;
  margin-bottom: 18px;
}
.diagnostics-empty-icon {
  color: #34d399;
  display: flex;
  align-items: center;
}

.specs-footer {
  margin-top: 6px;
  border-top: 1px solid #182330;
  padding-top: 12px;
}

/* Components Split View & Modern Explorer */
.components-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  gap: 12px;
}
.components-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  flex-shrink: 0;
}
.components-segmented-control {
  display: flex;
  background: #0f1620;
  border: 1px solid #1c2735;
  border-radius: 8px;
  padding: 2px;
  gap: 2px;
}
.segmented-btn {
  font: inherit;
  font-size: 11px;
  font-weight: 500;
  padding: 5px 12px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #94a3b8;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  transition: all 0.15s ease;
}
.segmented-btn:hover {
  color: #f1f5f9;
}
.segmented-btn.active {
  background: #0284c7;
  color: #ffffff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
}
.components-search-box {
  flex: 1;
  max-width: 380px;
  position: relative;
  display: flex;
  align-items: center;
}
.components-search-input {
  width: 100%;
  font: inherit;
  font-size: 11.5px;
  background: #0f1621;
  border: 1px solid #1c2735;
  border-radius: 7px;
  padding: 6px 10px 6px 28px;
  color: #f1f5f9;
  outline: none;
  transition: border-color 0.15s ease;
}
.components-search-input:focus {
  border-color: #38bdf8;
  box-shadow: 0 0 0 1px rgba(56, 189, 248, 0.25);
}
.components-search-icon {
  position: absolute;
  left: 9px;
  color: #64748b;
  pointer-events: none;
  display: flex;
  align-items: center;
}
.components-action-btn {
  font: inherit;
  font-size: 11px;
  padding: 6px 12px;
  background: #141f2d;
  border: 1px solid #233448;
  border-radius: 7px;
  color: #38bdf8;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  transition: all 0.15s ease;
}
.components-action-btn:hover {
  background: #1c2b3e;
  border-color: #38bdf8;
  color: #ffffff;
}
.components-split {
  display: flex;
  gap: 12px;
  flex: 1;
  min-height: 0;
  height: calc(100% - 46px);
}
.components-tree-panel {
  flex: 1.1;
  min-width: 280px;
  background: #0b1118;
  border: 1px solid #182330;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  height: 100%;
}
.panel-pane-header {
  padding: 9px 12px;
  font-size: 11px;
  font-weight: 600;
  background: #0f1621;
  border-bottom: 1px solid #182330;
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: #cbd5e1;
  flex-shrink: 0;
}
.components-tree-list {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  height: 100%;
}
.tree-row {
  width: 100%;
  display: flex !important;
  align-items: center;
  gap: 7px;
  text-align: left;
  border: 0 !important;
  border-radius: 0 !important;
  border-bottom: 1px solid #131c26 !important;
  padding: 7px 10px 7px calc(10px + var(--depth) * 14px) !important;
  background: #0c1219 !important;
  cursor: pointer;
  transition: background 0.12s ease;
  font-size: 11.5px;
}
.tree-row:last-child {
  border-bottom: 0 !important;
}
.tree-row:hover {
  background: #141f2d !important;
}
.tree-row.selected {
  background: #172638 !important;
  border-color: rgba(56, 189, 248, 0.3) !important;
  box-shadow: inset 3px 0 0 #38bdf8;
}
.tree-row.selected .tree-node-name {
  color: #38bdf8;
}
.node-pill {
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: .02em;
  padding: 1.5px 6px;
  border-radius: 4px;
}
.node-pill.comp {
  background: #311c47;
  color: #d8b4fe;
}
.node-pill.widget {
  background: #0c2d48;
  color: #7dd3fc;
}
.node-pill.dom {
  background: #1e293b;
  color: #94a3b8;
}
.tree-node-name {
  font-size: 11.5px;
  color: #f1f5f9;
  font-weight: 600;
}
.tree-node-role {
  font-size: 11px;
  color: #38bdf8;
  font-family: ui-monospace, monospace;
}
.tree-node-preview {
  color: #64748b;
  font-size: 10.5px;
  font-style: italic;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 110px;
}
.tree-node-file {
  margin-left: auto;
  color: #64748b;
  font-size: 10px;
  font-family: ui-monospace, monospace;
}
.components-detail-panel {
  flex: 1.2;
  min-width: 280px;
  background: #0b1118;
  border: 1px solid #182330;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  padding: 14px 16px;
  height: 100%;
}
.detail-container {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.empty-detail {
  padding: 40px 20px;
  text-align: center;
  color: #64748b;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.empty-icon {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: #141f2d;
  color: #38bdf8;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 4px;
}
.detail-header {
  border-bottom: 1px solid #182330;
  padding-bottom: 12px;
}
.detail-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}
.detail-title {
  font-size: 15px;
  font-weight: 700;
  color: #ffffff;
  margin: 0;
}
.detail-badges {
  display: flex;
  gap: 6px;
}
.detail-sub {
  font-size: 11px;
  color: #94a3b8;
  font-family: ui-monospace, monospace;
  margin-bottom: 10px;
}
.detail-actions {
  display: flex;
  gap: 8px;
}
.btn-detail-action {
  font: inherit;
  font-size: 11px;
  padding: 5px 10px;
  background: #141f2d;
  border: 1px solid #233448;
  border-radius: 6px;
  color: #cbd5e1;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 5px;
  transition: all 0.15s ease;
}
.btn-detail-action:hover {
  background: #1c2b3e;
  border-color: #38bdf8;
  color: #38bdf8;
}
.detail-explainer {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  background: #0f1824;
  border: 1px solid #1c2d40;
  border-radius: 8px;
  padding: 10px 12px;
}
.explainer-icon {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: #141f2d;
  color: #38bdf8;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.explainer-content strong {
  display: block;
  font-size: 11.5px;
  color: #38bdf8;
  margin-bottom: 2px;
}
.explainer-content span {
  display: block;
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.4;
}
.detail-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.detail-section-title {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: .06em;
  color: #64748b;
  margin: 0;
}
.detail-kv-grid {
  display: flex;
  flex-direction: column;
}
.detail-kv-grid .kv {
  padding: 6px 0;
  grid-template-columns: 140px 1fr;
}
.detail-entities-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.detail-entity-row {
  background: #0f1621;
  border: 1px solid #1c2735;
  border-radius: 7px;
  padding: 8px 10px;
}
.ent-top {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.ent-name {
  font-size: 12px;
  color: #f1f5f9;
}
.token-table {
  display: flex;
  flex-direction: column;
  background: #0f1621;
  border: 1px solid #1c2735;
  border-radius: 8px;
  overflow: hidden;
}
.token-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  border-bottom: 1px solid #141e2a;
  font-size: 11px;
}
.token-row:last-child {
  border-bottom: 0;
}
.token-key {
  color: #94a3b8;
  font-family: ui-monospace, monospace;
}
.token-val {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #38bdf8;
}
.color-swatch {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  display: inline-block;
}
.modules-view {
  flex: 1;
  overflow-y: auto;
}
.modules-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 12px;
}
.module-card {
  background: #0b1118;
  border: 1px solid #182330;
  border-radius: 10px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: all 0.15s ease;
}
.module-card:hover {
  border-color: #38bdf8;
  transform: translateY(-1px);
}
.module-card-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  border-bottom: 1px solid #141e2a;
  padding-bottom: 8px;
}
.module-card-name {
  display: block;
  font-size: 13px;
  color: #ffffff;
}
.module-card-file {
  display: block;
  font-size: 10.5px;
  color: #64748b;
  font-family: ui-monospace, monospace;
}
.module-card-body {
  display: flex;
  flex-direction: column;
}
.module-card-body .kv {
  padding: 5px 0;
  grid-template-columns: 140px 1fr;
}
.module-card-footer {
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px solid #141e2a;
}

/* General Layout Elements */
.section h2 {
  font-size: 13.5px;
  font-weight: 700;
  margin: 0 0 14px;
  color: #f8fafc;
}
.muted {
  color: #94a3b8;
}
.primary {
  color: #f1f5f9;
}
.metric {
  color: #38bdf8;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}
.kv {
  display: grid;
  grid-template-columns: 160px 1fr;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px solid #141d28;
  word-break: break-word;
  font-size: 11.5px;
}
.entry, .json {
  border: 1px solid #1e2b3b;
  border-radius: 8px;
  background: #0f1621;
  margin: 8px 0;
  overflow: hidden;
}
.entry summary, .json summary {
  padding: 9px 12px;
  cursor: pointer;
  display: flex;
  gap: 8px;
  align-items: center;
  font-weight: 500;
}
.entry > .kv, .entry > .json, .entry > button {
  margin: 0 12px 10px;
}
.badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 10px;
  background: #1e2c3c;
  color: #7dd3fc;
  font-size: 10px;
  font-weight: 600;
}
.badge.error {
  background: #4c0519;
  color: #fecdd3;
}
.badge.warning, .badge.warn {
  background: #451a03;
  color: #fef08a;
}
.badge.ok, .badge.success {
  background: #064e3b;
  color: #a7f3d0;
}

.json pre {
  margin: 0;
  padding: 12px;
  background: #060a0e;
  border-top: 1px solid #1e2b3b;
  overflow: auto;
  color: #cbd5e1;
  font: 11px/1.5 ui-monospace, SFMono-Regular, Consolas, monospace;
  max-height: 280px;
}
.actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}
.actions button {
  font: inherit;
  color: #ffffff;
  background: #0284c7;
  border: 1px solid #38bdf8;
  border-radius: 7px;
  padding: 6px 12px;
  cursor: pointer;
  font-weight: 500;
  transition: all 0.15s ease;
}
.actions button:hover {
  background: #0369a1;
}
.small {
  font-size: 10.5px !important;
  padding: 4px 8px !important;
}
.empty {
  padding: 24px;
  border: 1px dashed #243447;
  border-radius: 10px;
  color: #94a3b8;
  text-align: center;
  font-size: 12px;
  background: #0c1219;
}
.problem {
  display: grid;
  grid-template-columns: auto auto 1fr;
  gap: 9px;
  align-items: start;
  padding: 10px 12px;
  border: 1px solid #4c0519;
  border-radius: 8px;
  background: #170b10;
  margin: 7px 0;
}
.problem.warning {
  border-color: #78350f;
  background: #191207;
}
.problem .muted {
  grid-column: 2 / 4;
}
`;
