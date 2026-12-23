export const OVERLAY_CSS_BASE = `
:host {
  all: initial;
  color-scheme: dark;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  position: fixed;
  z-index: 2147483647;
  right: 18px;
  bottom: 18px;
  color: #f1f5f9;
  box-sizing: border-box;
}

*, *::before, *::after {
  box-sizing: border-box;
}

::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.16);
  border-radius: 3px;
}
::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.28);
}
* {
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.16) transparent;
}

.shell {
  font: 12px/1.45 inherit;
}

/* Floating Launcher Pill */
.pill {
  height: 38px;
  min-width: 96px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(13, 20, 29, 0.9);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  color: #f1f5f9;
  border-radius: 20px;
  padding: 0 14px;
  display: flex;
  align-items: center;
  gap: 8px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(56, 189, 248, 0.15);
  cursor: pointer;
  transition: all 0.18s ease;
}
.pill:hover {
  background: rgba(20, 31, 46, 0.98);
  transform: translateY(-2px);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.6), 0 0 18px rgba(56, 189, 248, 0.35);
  border-color: rgba(56, 189, 248, 0.4);
}
.pill .logo {
  font-weight: 900;
  letter-spacing: .05em;
  background: linear-gradient(135deg, #38bdf8, #818cf8);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}
.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #34d399;
  box-shadow: 0 0 8px rgba(52, 211, 153, 0.6);
}
.status-dot.error {
  background: #f43f5e;
  box-shadow: 0 0 8px rgba(244, 63, 94, 0.8);
  animation: pulse 1.2s infinite;
}
.status-dot.busy {
  background: #fbbf24;
  box-shadow: 0 0 8px rgba(251, 191, 36, 0.8);
  animation: pulse 1s infinite;
}
.problem-count {
  min-width: 18px;
  height: 18px;
  border-radius: 9px;
  background: #881337;
  color: #ffe4e6;
  display: inline-grid;
  place-items: center;
  font-size: 10px;
  font-weight: 700;
  padding: 0 4px;
}
.problem-count.warn {
  background: #78350f;
  color: #fef3c7;
}

/* Floating Picker Banner */
.picker-banner {
  position: fixed;
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  background: #0284c7;
  color: #ffffff;
  padding: 8px 16px;
  border-radius: 20px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45), 0 0 20px rgba(56, 189, 248, 0.55);
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  font-weight: 500;
  z-index: 2147483647;
  animation: slideDown 0.2s ease-out;
}
.picker-banner[hidden] {
  display: none;
}
.picker-banner-cancel {
  background: rgba(255, 255, 255, 0.22);
  border: 0;
  color: #ffffff;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-size: 14px;
  line-height: 1;
}
.picker-banner-cancel:hover {
  background: rgba(255, 255, 255, 0.4);
}

/* Main DevTools Panel */
.panel {
  position: absolute;
  right: 0;
  bottom: 44px;
  width: min(980px, calc(100vw - 36px));
  height: min(680px, calc(100vh - 80px));
  background: #090d13;
  border: 1px solid #1e2b3b;
  border-radius: 16px;
  box-shadow: 0 25px 70px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transition: width 0.2s ease, height 0.2s ease, bottom 0.2s ease, right 0.2s ease;
}
.panel[hidden] {
  display: none;
}
.panel.maximized {
  width: calc(100vw - 36px);
  height: calc(100vh - 40px);
  bottom: 18px;
  right: 18px;
}

/* Panel Header */
.panel header {
  height: 52px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  border-bottom: 1px solid #1a2533;
  background: #0f1722;
  gap: 12px;
  flex-shrink: 0;
}
.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.brand {
  display: flex;
  align-items: center;
  gap: 6px;
}
.brand-badge {
  background: linear-gradient(135deg, #0284c7, #6366f1);
  color: #ffffff;
  font-weight: 800;
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 6px;
  letter-spacing: .04em;
}
.brand-title {
  font-weight: 700;
  font-size: 13px;
  color: #f8fafc;
}
.route-pill {
  display: flex;
  align-items: center;
  gap: 5px;
  background: #15202c;
  border: 1px solid #223142;
  border-radius: 6px;
  padding: 3px 8px;
  font-size: 11px;
  color: #94a3b8;
  white-space: nowrap;
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.route-icon {
  color: #38bdf8;
  font-size: 14px;
  line-height: 1;
}
.header-center {
  display: flex;
  align-items: center;
}
.header-status {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: #94a3b8;
  background: #141f2b;
  padding: 4px 10px;
  border-radius: 12px;
  border: 1px solid #1f2e3f;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.header-btn {
  font: inherit;
  color: #cbd5e1;
  background: #162230;
  border: 1px solid #243447;
  border-radius: 8px;
  padding: 6px 10px;
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: all 0.15s ease;
  font-size: 11px;
}
.header-btn:hover {
  background: #1f3044;
  border-color: #38bdf8;
  color: #ffffff;
}
.header-btn.active {
  background: #0284c7;
  border-color: #38bdf8;
  color: #ffffff;
  box-shadow: 0 0 12px rgba(56, 189, 248, 0.4);
}
.header-btn.icon-only {
  padding: 6px;
  width: 30px;
  height: 30px;
  justify-content: center;
}
.header-btn.close:hover {
  background: #991b1b;
  border-color: #ef4444;
}

/* Panel Body & Sidebar Navigation */
.panel-body {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.tabs {
  width: 210px;
  flex-shrink: 0;
  background: #0b1118;
  border-right: 1px solid #182330;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  padding: 10px 8px;
  gap: 2px;
}
.nav-category-header {
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: .08em;
  color: #64748b;
  padding: 10px 8px 4px;
  text-transform: uppercase;
}
.nav-category-header:first-child {
  padding-top: 2px;
}
.nav-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 9px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: #94a3b8;
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
  text-align: left;
  transition: all 0.12s ease;
  white-space: nowrap;
}
.nav-item:hover {
  background: #131c27;
  color: #f1f5f9;
}
.nav-item.active {
  background: #182535;
  color: #38bdf8;
  border-color: rgba(56, 189, 248, 0.25);
  font-weight: 600;
  box-shadow: inset 3px 0 0 #38bdf8;
}
.nav-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: inherit;
  flex-shrink: 0;
}
.nav-label {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
}
.nav-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 9px;
  background: #1c2937;
  color: #94a3b8;
  font-weight: 600;
}
.nav-badge.warn {
  background: #422006;
  color: #fef08a;
}
.nav-badge.error {
  background: #4c0519;
  color: #fecdd3;
  animation: pulse 1.5s infinite;
}

/* Content Area */
.content {
  flex: 1;
  min-width: 0;
  height: 100%;
  overflow-y: auto;
  padding: 18px 22px;
  background: #090d13;
  user-select: text;
  -webkit-user-select: text;
}
.pill, .header-btn, .nav-item, .segmented-btn, .tree-row, .btn-locate, .btn-detail-action, .stat-card, .filter-pill {
  user-select: none;
  -webkit-user-select: none;
}

/* Footer */
.panel footer {
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  border-top: 1px solid #1a2533;
  color: #64748b;
  font-size: 10.5px;
  background: #0b1118;
  flex-shrink: 0;
}
.footer-kbd {
  font-family: ui-monospace, monospace;
  background: #16202c;
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid #233140;
}

/* Overview Screen Elements */
.overview-container {
  display: flex;
  flex-direction: column;
}
.hero-card {
  background: linear-gradient(135deg, #111a25 0%, #0d151e 100%);
  border: 1px solid #1e2c3c;
  border-radius: 12px;
  padding: 16px 18px;
  margin-bottom: 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
}
.hero-title {
  font-size: 15px;
  font-weight: 700;
  color: #ffffff;
  margin-bottom: 4px;
}
.hero-subtitle {
  font-size: 12px;
  color: #94a3b8;
  margin-bottom: 10px;
}
.hero-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.hero-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  background: #172332;
  border: 1px solid #233448;
  border-radius: 6px;
  font-size: 10.5px;
  color: #cbd5e1;
}
.hero-chip.accent {
  background: rgba(56, 189, 248, 0.12);
  border-color: rgba(56, 189, 248, 0.3);
  color: #38bdf8;
}
.hero-chip.ok {
  background: rgba(52, 211, 153, 0.12);
  border-color: rgba(52, 211, 153, 0.3);
  color: #34d399;
}
.hero-chip.error {
  background: rgba(244, 63, 94, 0.15);
  border-color: rgba(244, 63, 94, 0.4);
  color: #fb7185;
}

.cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 18px;
}
.stat-card {
  font: inherit;
  width: 100%;
  padding: 12px 14px;
  background: #0f1620;
  border: 1px solid #1c2735;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  text-align: left;
  cursor: pointer;
  transition: all 0.15s ease;
  position: relative;
  overflow: hidden;
}
.stat-card:hover {
  background: #15202e;
  border-color: #38bdf8;
  transform: translateY(-1px);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35);
}
.stat-card .card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
}
.stat-card .card-title {
  font-size: 11.5px;
  color: #94a3b8;
  font-weight: 500;
}
.stat-card .card-arrow {
  color: #475569;
  font-size: 12px;
  transition: transform 0.15s ease, color 0.15s ease;
  display: flex;
  align-items: center;
}
.stat-card:hover .card-arrow {
  color: #38bdf8;
  transform: translateX(2px);
}
.stat-card .card-value {
  font-size: 20px;
  font-weight: 700;
  color: #ffffff;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}
.stat-card .card-hint {
  font-size: 11px;
  color: #64748b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.stat-card.status-error {
  border-color: rgba(244, 63, 94, 0.45);
  background: linear-gradient(135deg, #1b0e13 0%, #120a0d 100%);
}
.stat-card.status-error .card-value {
  color: #fda4af;
}
.stat-card.status-error .card-hint {
  color: #f43f5e;
}
.stat-card.status-error:hover {
  border-color: #f43f5e;
  box-shadow: 0 8px 20px rgba(244, 63, 94, 0.25);
}
.stat-card.status-warn {
  border-color: rgba(245, 158, 11, 0.4);
  background: linear-gradient(135deg, #1a140b 0%, #120e08 100%);
}
.stat-card.status-warn .card-value {
  color: #fde68a;
}

/* Quick Actions */
.quick-actions-section {
  margin-bottom: 18px;
}
.section-heading {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: .08em;
  color: #64748b;
  margin-bottom: 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.quick-actions-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.action-card {
  font: inherit;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 14px;
  background: #0f1722;
  border: 1px solid #1d2b3c;
  border-radius: 10px;
  cursor: pointer;
  text-align: left;
  transition: all 0.15s ease;
  color: #f1f5f9;
}
.action-card:hover {
  background: #172435;
  border-color: #38bdf8;
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.3);
}
.action-card-icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: #192637;
  color: #38bdf8;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.action-card-body strong {
  display: block;
  font-size: 12px;
  color: #f8fafc;
  margin-bottom: 2px;
}
.action-card-body span {
  display: block;
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.35;
}

/* Diagnostics Preview */
.diagnostics-preview {
  margin-bottom: 18px;
  border: 1px solid rgba(244, 63, 94, 0.35);
  border-radius: 10px;
  background: #140b0e;
  padding: 14px;
}
.diagnostics-preview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}
.diagnostics-preview-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 700;
  color: #fda4af;
}
`;
