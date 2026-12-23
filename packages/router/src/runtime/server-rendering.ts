import type { ServerRenderContext } from '@vx-foundation/runtime/server';
import type { RouteLocation, RuntimeServerRouteRecord, VXServerRouteComponentModule } from '../types.js';
import type { SEOMetadata } from '@vx-foundation/types';
import { mergeRouteMetadata } from '../metadata-merge.js';

export interface LoadedServerSlotModule {
  readonly name: string;
  readonly layoutIndex: number;
  readonly module: VXServerRouteComponentModule;
}

export interface LoadedServerRouteModules {
  readonly page: VXServerRouteComponentModule;
  readonly layouts: VXServerRouteComponentModule[];
  readonly slots: LoadedServerSlotModule[];
}

export async function loadServerRouteModules(
  route: RuntimeServerRouteRecord,
  signal: AbortSignal
): Promise<LoadedServerRouteModules> {
  if (!route.loadPage) throw new Error(`Route '${route.id}' does not provide a server page loader.`);
  const slotPromises = (route.loadSlots ?? []).map(async (slot): Promise<LoadedServerSlotModule | null> => {
    const loader = slot.loadPage ?? slot.loadDefault;
    if (!loader) return null;
    const mod = await loader();
    return { name: slot.name, layoutIndex: slot.layoutIndex, module: mod };
  });
  const [page, layouts, rawSlots] = await Promise.all([
    route.loadPage(),
    Promise.all(route.loadLayouts.map((load) => load())),
    Promise.all(slotPromises)
  ]);
  if (signal.aborted) throw signal.reason ?? new DOMException('Request aborted.', 'AbortError');
  const slots = rawSlots.filter((item): item is LoadedServerSlotModule => item !== null);
  return { page, layouts, slots };
}

export async function renderModule(
  module: VXServerRouteComponentModule,
  props: Readonly<Record<string, unknown>>,
  context: ServerRenderContext,
  content: Readonly<Record<string, unknown>>
): Promise<string> {
  if (!module.renderComponent) throw new TypeError('VX server route module does not export renderComponent().');
  return module.renderComponent(props, context, content);
}

export async function renderServerRouteBranch(
  modules: LoadedServerRouteModules,
  props: Readonly<Record<string, unknown>>,
  context: ServerRenderContext,
  slotOverrides?: ReadonlyMap<string, { readonly layoutIndex?: number; readonly module: VXServerRouteComponentModule; readonly props?: Readonly<Record<string, unknown>> }>
): Promise<string> {
  let rendered = await renderModule(modules.page, props, context, {});
  for (let index = modules.layouts.length - 1; index >= 0; index -= 1) {
    const layout = modules.layouts[index]!;
    const child = rendered;
    const contentProviders: Record<string, () => Promise<string>> = {
      route: async () => child
    };
    for (const slot of modules.slots) {
      if (slot.layoutIndex !== index) continue;
      const slotMod = slot.module;
      contentProviders[slot.name] = async () => renderModule(slotMod, props, context, {});
    }
    if (slotOverrides) {
      for (const [slotName, override] of slotOverrides) {
        const targetIndex = override.layoutIndex ?? modules.layouts.length - 1;
        if (targetIndex !== index) continue;
        contentProviders[slotName] = async () => renderModule(override.module, override.props ?? props, context, {});
      }
    }
    rendered = await renderModule(layout, props, context, contentProviders);
  }
  return rendered;
}

export function routeProps(location: RouteLocation, data: Readonly<Record<string, unknown>> = Object.freeze({})): Readonly<Record<string, unknown>> {
  return Object.freeze({ ...location.params, route: location, pathname: location.pathname, search: location.searchValues ?? location.search, hash: location.hash, data });
}

export async function resolveServerRouteMetadata(
  _route: RuntimeServerRouteRecord,
  modules: { page: VXServerRouteComponentModule; layouts: VXServerRouteComponentModule[] },
  props: Readonly<Record<string, unknown>>,
  context: ServerRenderContext
): Promise<SEOMetadata> {
  let metadata: SEOMetadata = {};
  for (const layout of modules.layouts) {
    if (layout.resolveMetadata) metadata = mergeRouteMetadata(metadata, await layout.resolveMetadata(props, context));
  }
  if (modules.page.resolveMetadata) metadata = mergeRouteMetadata(metadata, await modules.page.resolveMetadata(props, context));
  return Object.freeze(metadata);
}
