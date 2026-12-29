/**
 * Where icons come from. The runtime does not carry icon data and does not depend on a package
 * that does: `@vx-foundation/icons` is installed by the project that shows icons, and the
 * application entry gives its renderer to the runtime here. Without a source an icon stays empty
 * and the missing package is named once.
 */

export type IconProps = Readonly<Record<string, unknown>>;
/** Answers at once, for server rendering and for icons whose data is already loaded. */
export type IconRenderer = (name: string, props?: IconProps) => string | null | undefined;
/** Answers later, so the browser downloads only the icon set a page shows. */
export type IconLoader = (name: string, props?: IconProps) => Promise<string | null | undefined>;

export interface IconSource {
  readonly render?: IconRenderer;
  readonly load?: IconLoader;
}

interface IconSourceState { source: IconSource; reported: boolean; registered?: Map<string, (props?: IconProps) => string> }

// One state per process or page, not per copy of this module: a development server can load the
// runtime twice (once through the bundler, once through Node), and the entry that sets the source
// and the code that renders must meet.
const STATE = Symbol.for('vx.runtime.icon-source');
function state(): IconSourceState {
  const holder = globalThis as { [STATE]?: IconSourceState };
  return holder[STATE] ??= { source: {}, reported: false };
}

/** Sets the icon source of this application. Called by the generated application entry. */
export function setIconSource(next: IconSource): void {
  const current = state();
  current.source = { ...current.source, ...next };
}

/**
 * Adds icons whose data came with the code that shows them. A build writes this call into each
 * compiled view for the icon names the view writes as text, so those icons are drawn at once and
 * no icon set is downloaded for them.
 */
export function registerIcons<Definition>(render: (definition: Definition, props?: IconProps) => string, icons: Readonly<Record<string, Definition>>): void {
  const registered = state().registered ??= new Map();
  for (const [name, definition] of Object.entries(icons)) registered.set(name, (props) => render(definition, props));
}

/** For tests: forgets the icon source and the missing-package report. */
export function resetIconSource(): void {
  const current = state();
  current.source = {};
  current.reported = false;
  current.registered?.clear();
}

function renderer(): IconRenderer | undefined {
  const { source } = state();
  if (source.render) return source.render;
  // `@vx-foundation/icons/register`, imported by an application itself, publishes its renderer here.
  const published = (globalThis as { __VX_ICON_RESOLVER__?: IconRenderer }).__VX_ICON_RESOLVER__;
  return typeof published === 'function' ? published : undefined;
}

/** The icon markup when it can be answered at once, from a registered icon or a renderer; `null` otherwise. */
export function renderIconNow(name: string, props?: IconProps): string | null {
  const registered = state().registered?.get(name);
  if (registered) return registered(props);
  const render = renderer();
  if (render) return render(name, props) ?? null;
  if (!state().source.load) reportMissingIconSource(name);
  return null;
}

/** The icon markup from the loader, or `null` when the application has no loader. */
export function loadIcon(name: string, props?: IconProps): Promise<string | null> | null {
  const { source } = state();
  if (!source.load) return null;
  return source.load(name, props).then((svg) => svg ?? null);
}

/** Whether a renderer answers at once, so a caller need not wait for the loader. */
export function hasIconRenderer(): boolean {
  return renderer() !== undefined;
}

function reportMissingIconSource(name: string): void {
  const current = state();
  if (current.reported) return;
  current.reported = true;
  console.warn(`[VX] VX_OPTIONAL_PACKAGE_REQUIRED: the icon '${name}' was not rendered because the project does not have @vx-foundation/icons. Run 'vx add icons'.`);
}
