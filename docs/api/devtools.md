# @vx-foundation/devtools

Browser DevTools protocol, inspector store, performance timeline, and runtime bridge for VX.

Current package line: `0.3.0`.

## Public entries

- `.` -> `./dist/index.d.ts`
- `./bridge` -> `./dist/bridge.d.ts`
- `./protocol` -> `./dist/protocol.d.ts`
- `./pwa` -> `./dist/pwa.d.ts`
- `./render-fabric` -> `./dist/render-fabric.d.ts`

## Exported symbols

- `AccessibilityIssue` - interface in `inspector.ts`
- `accessibilityPanel` - function in `overlay-tabs-audit.ts`
- `actionRow` - function in `overlay-ui.ts`
- `auditAccessibility` - function in `inspector.ts`
- `badge` - function in `overlay-ui.ts`
- `buildLabel` - function in `overlay-ui.ts`
- `bundlePanel` - function in `overlay-tabs-audit.ts`
- `button` - function in `overlay-ui.ts`
- `componentInclusionReasons` - function in `inspector.ts`
- `components` - function in `overlay-tabs-components.ts`
- `composedVXElement` - function in `overlay-ui.ts`
- `connectPWAInspector` - function in `pwa.ts`
- `connectRenderFabricInspector` - function in `render-fabric.ts`
- `createActionCard` - function in `overlay-ui.ts`
- `createDevtoolsBridge` - function in `bridge.ts`
- `createWindowTransport` - function in `transport.ts`
- `cssEscape` - function in `overlay-ui.ts`
- `currentRoute` - function in `inspector.ts`
- `dataPanel` - function in `overlay-tabs-data.ts`
- `DevtoolsApplicationManifest` - interface in `protocol.ts`
- `DevtoolsBridge` - interface in `bridge.ts`
- `DevtoolsCategory` - type in `protocol.ts`
- `DevtoolsComponentManifest` - interface in `protocol.ts`
- `DevtoolsEntity` - interface in `protocol.ts`
- `DevtoolsEntityCategory` - type in `protocol.ts`
- `DevtoolsEvent` - interface in `protocol.ts`
- `DevtoolsMetric` - interface in `protocol.ts`
- `DevtoolsOverlay` - interface in `overlay-ui.ts`
- `DevtoolsOverlayOptions` - interface in `overlay-ui.ts`
- `DevtoolsRouteManifest` - interface in `protocol.ts`
- `DevtoolsSnapshot` - interface in `protocol.ts`
- `DevtoolsSourceLocation` - interface in `protocol.ts`
- `DevtoolsSourcePoint` - interface in `protocol.ts`
- `DevtoolsStore` - class in `store.ts`
- `DevtoolsTab` - type in `overlay-ui.ts`
- `DevtoolsTransport` - interface in `protocol.ts`
- `DevtoolsViewSource` - interface in `protocol.ts`
- `diagnosticPayload` - function in `overlay-ui.ts`
- `DOMInspectorNode` - interface in `inspector.ts`
- `domInstanceId` - function in `inspector.ts`
- `empty` - function in `overlay-ui.ts`
- `entities` - function in `overlay-ui.ts`
- `errorMessage` - function in `overlay-ui.ts`
- `escapeHtml` - function in `overlay-ui.ts`
- `ExternalFrameworkInspectorDiagnostic` - interface in `external-framework.ts`
- `ExternalFrameworkInspectorIsland` - interface in `external-framework.ts`
- `ExternalFrameworkInspectorSnapshot` - interface in `external-framework.ts`
- `ExternalFrameworkIslandStatus` - type in `external-framework.ts`
- `externalFrameworkPanel` - function in `overlay-tabs-data.ts`
- `formatBytes` - function in `overlay-ui.ts`
- `formatTimestamp` - function in `overlay-ui.ts`
- `getGlobalDevtoolsBridge` - function in `bridge.ts`
- `getNodePresentation` - function in `overlay-tabs-components.ts`
- `HydrationInspectorSnapshot` - interface in `inspector.ts`
- `hydrationPanel` - function in `overlay-tabs-data.ts`
- `inertOverlay` - function in `overlay-ui.ts`
- `inspectDOM` - function in `inspector.ts`
- `inspectExternalFramework` - function in `external-framework.ts`
- `inspectHydration` - function in `inspector.ts`
- `inspectMountedDOM` - function in `inspector.ts`
- `inspectSEO` - function in `inspector.ts`
- `installGlobalDevtoolsBridge` - function in `bridge.ts`
- `isRecord` - function in `overlay-ui.ts`
- `jsonBlock` - function in `overlay-ui.ts`
- `kv` - function in `overlay-ui.ts`
- `latestMetric` - function in `inspector.ts`
- `MatchedCSSRule` - interface in `inspector.ts`
- `matchedCSSRules` - function in `inspector.ts`
- `mountDevtoolsOverlay` - function in `overlay.ts`
- `MountedDOMNode` - interface in `inspector.ts`
- `NodePresentation` - interface in `overlay-tabs-components.ts`
- `openAccordions` - const in `overlay-ui.ts`
- `OVERLAY_CSS` - const in `overlay-styles-panels.ts`
- `OVERLAY_CSS_BASE` - const in `overlay-styles-base.ts`
- `OVERLAY_CSS_COMPONENTS` - const in `overlay-styles-components.ts`
- `OVERLAY_CSS_PANELS` - const in `overlay-styles-panels.ts`
- `problemsPanel` - function in `overlay-tabs-audit.ts`
- `PWAInspectorCacheGroup` - interface in `pwa.ts`
- `PWAInspectorConnection` - interface in `pwa.ts`
- `PWAInspectorConnectionOptions` - interface in `pwa.ts`
- `PWAInspectorDiagnostic` - interface in `pwa.ts`
- `PWAInspectorResource` - interface in `pwa.ts`
- `PWAInspectorServiceWorkerStatus` - type in `pwa.ts`
- `PWAInspectorSnapshot` - interface in `pwa.ts`
- `PWAInspectorUpdateState` - type in `pwa.ts`
- `pwaPanel` - function in `overlay-tabs-audit.ts`
- `reactivityPanel` - function in `overlay-tabs-components.ts`
- `renderComponentDetail` - function in `overlay-tabs-components.ts`
- `RenderFabricInspectorConnection` - interface in `render-fabric.ts`
- `RenderFabricInspectorConnectionOptions` - interface in `render-fabric.ts`
- `RenderFabricInspectorSnapshotPayload` - interface in `render-fabric.ts`
- `replacer` - function in `overlay-ui.ts`
- `required` - function in `overlay-ui.ts`
- `resolvedVisualTokens` - function in `inspector.ts`
- `routePanel` - function in `overlay-tabs-data.ts`
- `safeJSON` - function in `overlay-ui.ts`
- `section` - function in `overlay-ui.ts`
- `SEOInspectorSnapshot` - interface in `inspector.ts`
- `seoPanel` - function in `overlay-tabs-data.ts`
- `shouldRenderForCategory` - function in `overlay-ui.ts`
- `sourceIndex` - function in `inspector.ts`
- `statCard` - function in `overlay-ui.ts`
- `SVG_ICONS` - const in `overlay-ui.ts`
- `TAB_GROUPS` - const in `overlay-ui.ts`
- `TabGroup` - interface in `overlay-ui.ts`
- `text` - function in `overlay-ui.ts`
- `truncate` - function in `overlay-ui.ts`
- `visualPanel` - function in `overlay-tabs-data.ts`
- `VX_DEVTOOLS_SYMBOL` - const in `bridge.ts`

## Stability

Only entries listed above are public. Imports from `src`, `dist`, or undeclared files are unsupported and rejected by the official-application gate.
