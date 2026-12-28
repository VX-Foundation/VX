// Companion elements and behaviours of form fields, buttons, field groups and text.

export interface FieldMetaState {
  label: string;
  helperText: string;
  error: string;
  labelEl?: HTMLLabelElement;
  helperEl?: HTMLSpanElement;
  errorEl?: HTMLSpanElement;
  scheduled?: boolean;
}
export const fieldMetaStates = new WeakMap<HTMLElement, FieldMetaState>();

export function scheduleFieldMetaSync(node: HTMLElement, state: FieldMetaState): void {
  if (node.parentNode) {
    syncFieldMeta(node, state);
    return;
  }
  if (state.scheduled) return;
  state.scheduled = true;
  queueMicrotask(() => {
    state.scheduled = false;
    if (node.parentNode) syncFieldMeta(node, state);
  });
}

export function syncFieldMeta(node: HTMLElement, state: FieldMetaState): void {
  const parent = node.parentNode;
  if (!parent) return;
  const doc = node.ownerDocument;

  if (state.label) {
    if (!state.labelEl) {
      state.labelEl = doc.createElement('label');
      state.labelEl.className = 'vx-field-label';
      state.labelEl.dataset['vxFieldMeta'] = 'label';
    }
    state.labelEl.textContent = state.label;
    // The label needs an id to point at, so a click on it focuses the field.
    if (!node.id) node.id = `vx-field-${++fieldMetaSequence}`;
    state.labelEl.htmlFor = node.id;
    if (state.labelEl.parentNode !== parent) parent.insertBefore(state.labelEl, node);
  } else if (state.labelEl) {
    state.labelEl.remove();
    delete state.labelEl;
  }

  if (state.helperText) {
    if (!state.helperEl) {
      state.helperEl = doc.createElement('span');
      state.helperEl.className = 'vx-field-helper';
      state.helperEl.dataset['vxFieldMeta'] = 'helper';
      state.helperEl.id = `vx-field-helper-${++fieldMetaSequence}`;
    }
    // Assistive technology reads the helper text together with the field.
    linkDescription(node, state.helperEl.id, true);
    state.helperEl.textContent = state.helperText;
    if (state.helperEl.parentNode !== parent) parent.insertBefore(state.helperEl, node.nextSibling);
  } else if (state.helperEl) {
    linkDescription(node, state.helperEl.id, false);
    state.helperEl.remove();
    delete state.helperEl;
  }

  if (state.error) {
    if (!state.errorEl) {
      state.errorEl = doc.createElement('span');
      state.errorEl.className = 'vx-field-error';
      state.errorEl.setAttribute('role', 'alert');
      state.errorEl.dataset['vxFieldMeta'] = 'error';
      state.errorEl.id = `vx-field-error-${++fieldMetaSequence}`;
    }
    linkDescription(node, state.errorEl.id, true);
    state.errorEl.textContent = state.error;
    const anchor = state.helperEl?.parentNode === parent ? state.helperEl.nextSibling : node.nextSibling;
    if (state.errorEl.parentNode !== parent) parent.insertBefore(state.errorEl, anchor);
  } else if (state.errorEl) {
    linkDescription(node, state.errorEl.id, false);
    state.errorEl.remove();
    delete state.errorEl;
  }
}

export let fieldMetaSequence = 0;

/** Adds or removes one id in `aria-describedby` without touching ids owned by someone else (a form binding). */
export function linkDescription(node: HTMLElement, id: string, linked: boolean): void {
  const ids = (node.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((entry) => entry && entry !== id);
  if (linked) ids.push(id);
  if (ids.length > 0) node.setAttribute('aria-describedby', ids.join(' '));
  else node.removeAttribute('aria-describedby');
}

export const buttonLabels = new WeakMap<HTMLElement, Text>();

/** Updates the text of a button in its own text node, so icons and child widgets are left in place. */
export function setButtonLabel(node: HTMLElement, value: unknown): void {
  const text = value == null ? '' : String(value);
  let label = buttonLabels.get(node);
  if (!label || label.parentNode !== node) {
    const existing = [...node.childNodes].find((child): child is Text => child.nodeType === 3);
    label = existing ?? node.ownerDocument.createTextNode('');
    if (!existing) {
      const leftIcon = node.querySelector(':scope > [data-vx-btn-icon="left"]');
      node.insertBefore(label, leftIcon ? leftIcon.nextSibling : node.firstChild);
    }
    buttonLabels.set(node, label);
  }
  label.data = text;
}

/** FieldGroup: `label` is the legend of the fieldset and `description` a paragraph under it. */
export function setFieldGroupMeta(node: HTMLElement, property: string, value: unknown): void {
  const text = value == null ? '' : String(value);
  const kind = property === 'label' ? 'legend' : 'description';
  let element = node.querySelector<HTMLElement>(`:scope > [data-vx-field-meta="${kind}"]`);
  if (!text) { element?.remove(); if (kind === 'description') node.removeAttribute('aria-describedby'); return; }
  if (!element) {
    element = node.ownerDocument.createElement(kind === 'legend' ? 'legend' : 'p');
    element.dataset['vxFieldMeta'] = kind;
    element.className = kind === 'legend' ? 'vx-fieldgroup-legend' : 'vx-fieldgroup-description';
    if (kind === 'legend') node.prepend(element);
    else {
      const legend = node.querySelector(':scope > legend');
      node.insertBefore(element, legend ? legend.nextSibling : node.firstChild);
      element.id = `vx-fieldgroup-description-${++fieldMetaSequence}`;
      node.setAttribute('aria-describedby', element.id);
    }
  }
  element.textContent = text;
}

export const TEXT_BEHAVIOUR_PROPERTIES = new Set(['align', 'maxLines', 'truncate', 'selectable']);

export function setTextBehaviour(node: HTMLElement, property: string, value: unknown): void {
  const style = node.style;
  if (property === 'align') {
    style.setProperty('text-align', value == null ? '' : String(value));
    // An inline span has no line box of its own to align in.
    style.setProperty('display', value == null ? '' : 'block');
    return;
  }
  if (property === 'selectable') {
    style.setProperty('user-select', value === false ? 'none' : '');
    return;
  }
  if (property === 'truncate') {
    const on = value === true;
    style.setProperty('display', on ? 'block' : '');
    style.setProperty('overflow', on ? 'hidden' : '');
    style.setProperty('text-overflow', on ? 'ellipsis' : '');
    style.setProperty('white-space', on ? 'nowrap' : '');
    return;
  }
  const lines = Number(value);
  const on = Number.isInteger(lines) && lines > 0;
  style.setProperty('display', on ? '-webkit-box' : '');
  style.setProperty('-webkit-box-orient', on ? 'vertical' : '');
  style.setProperty('-webkit-line-clamp', on ? String(lines) : '');
  style.setProperty('overflow', on ? 'hidden' : '');
}
