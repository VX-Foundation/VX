export interface FrameworkIslandMountOptions {
  hydrate?: boolean;
}

export interface FrameworkIslandInstance<TProps extends Record<string, unknown>> {
  update(props: TProps): void;
  destroy(): void;
}

export interface FrameworkIsland<TProps extends Record<string, unknown>> {
  /** Opaque adapter identity supplied by the registered Official Optional Library. */
  readonly framework: string;
  mount(target: Element, props: TProps, options?: FrameworkIslandMountOptions): FrameworkIslandInstance<TProps>;
}

export interface FrameworkElementOptions<TProps extends Record<string, unknown>> {
  /** Maps element attributes to framework props. Attribute names must be lowercase. */
  attributes?: Readonly<Record<string, keyof TProps>>;
  /** Parses one observed attribute. The default preserves strings and maps a missing attribute to undefined. */
  parseAttribute?(name: string, value: string | null): unknown;
  initialProps?: TProps | (() => TProps);
  hydrate?: boolean;
}

/**
 * Exposes an island as a standards-based custom element that can be rendered by
 * VX without coupling the VX compiler to a framework compiler.
 */
export function defineFrameworkElement<TProps extends Record<string, unknown>>(
  tagName: string,
  island: FrameworkIsland<TProps>,
  options: FrameworkElementOptions<TProps> = {}
): CustomElementConstructor {
  if (typeof customElements === 'undefined' || typeof HTMLElement === 'undefined') {
    throw new Error(`Framework element '${tagName}' can only be defined in a browser.`);
  }
  validateTagName(tagName);
  // Defining the same island again (hot reload, a module evaluated twice) returns the element already registered.
  const registered = definedElements.get(tagName);
  if (registered && registered.island === island && customElements.get(tagName) === registered.element) return registered.element;
  const attributes = Object.freeze({ ...(options.attributes ?? {}) });
  for (const name of Object.keys(attributes)) {
    if (!/^[a-z][a-z0-9._-]*$/.test(name)) throw new TypeError(`Invalid observed attribute '${name}'.`);
  }
  const parse = options.parseAttribute ?? ((_name: string, value: string | null) => value ?? undefined);

  class VXFrameworkElement extends HTMLElement {
    static get observedAttributes(): string[] { return Object.keys(attributes); }
    #props = initialProps(options.initialProps);
    #instance: FrameworkIslandInstance<TProps> | undefined;
    #mountedOnce = false;

    get props(): TProps { return Object.freeze({ ...this.#props }) as TProps; }
    set props(value: TProps) {
      if (!record(value)) throw new TypeError(`Framework element '${tagName}' props must be an object.`);
      this.#props = { ...value } as TProps;
      this.#instance?.update(this.#props);
    }

    connectedCallback(): void {
      if (this.#instance) return;
      // Server markup exists only for the first mount; after a move the subtree was already destroyed.
      this.#instance = island.mount(this, this.#props, { hydrate: options.hydrate === true && !this.#mountedOnce });
      this.#mountedOnce = true;
    }

    disconnectedCallback(): void {
      this.#instance?.destroy();
      this.#instance = undefined;
    }

    attributeChangedCallback(name: string, _previous: string | null, value: string | null): void {
      const prop = attributes[name];
      if (!prop) return;
      this.#props = { ...this.#props, [prop]: parse(name, value) } as TProps;
      this.#instance?.update(this.#props);
    }
  }

  if (customElements.get(tagName)) throw new Error(`Custom element '${tagName}' is already defined.`);
  customElements.define(tagName, VXFrameworkElement);
  definedElements.set(tagName, { island, element: VXFrameworkElement });
  return VXFrameworkElement;
}

const definedElements = new Map<string, { island: unknown; element: CustomElementConstructor }>();

function initialProps<TProps extends Record<string, unknown>>(value: TProps | (() => TProps) | undefined): TProps {
  const props = typeof value === 'function' ? value() : value;
  if (props !== undefined && !record(props)) throw new TypeError('Framework element initialProps must produce an object.');
  return { ...(props ?? {}) } as TProps;
}

function validateTagName(value: string): void {
  // A hyphen after the first character, with at least one character after it.
  const hyphen = value.indexOf('-', 1);
  if (!/^[a-z][a-z0-9._-]*$/.test(value) || hyphen === -1 || hyphen === value.length - 1 || value.startsWith('xml')) {
    throw new TypeError(`Framework custom-element name '${value}' must be a valid lowercase name containing a hyphen.`);
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
