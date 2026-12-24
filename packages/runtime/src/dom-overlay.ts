// Behaviour shared by panels that cover the page: scroll locking, focus containment and removal tracking.

export const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
export const scrollLocks = new WeakMap<Document, { count: number; previous: string }>();

/** Stops the page behind an overlay from scrolling; the returned function gives the scrolling back. */
export function lockPageScroll(doc: Document): () => void {
  const root = doc.documentElement;
  const lock = scrollLocks.get(doc) ?? { count: 0, previous: '' };
  if (lock.count === 0) {
    lock.previous = root.style.overflow;
    root.style.overflow = 'hidden';
  }
  lock.count += 1;
  scrollLocks.set(doc, lock);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    lock.count -= 1;
    if (lock.count === 0) root.style.overflow = lock.previous;
  };
}

/**
 * A panel that covers the page (Drawer): takes the focus when it appears, keeps Tab inside it,
 * blocks the scrolling behind it, and hands the focus back when it leaves the page.
 */
export function installOverlayPanel(node: HTMLElement): void {
  if (!node.isConnected) return;
  const doc = node.ownerDocument;
  const previous = doc.activeElement instanceof HTMLElement ? doc.activeElement : null;
  const unlock = lockPageScroll(doc);
  if (!node.hasAttribute('tabindex')) node.tabIndex = -1;
  node.focus({ preventScroll: true });
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Tab') return;
    const items = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
    if (items.length === 0) { event.preventDefault(); return; }
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = doc.activeElement;
    if (event.shiftKey && (active === first || active === node)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
  };
  node.addEventListener('keydown', onKeyDown);
  whenRemoved(node, () => {
    node.removeEventListener('keydown', onKeyDown);
    unlock();
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  });
}


/** Runs `callback` once, when the element is no longer part of the page. */
export function whenRemoved(node: HTMLElement, callback: () => void): void {
  const body = node.ownerDocument.body;
  if (!body || typeof MutationObserver === 'undefined') return;
  const observer = new MutationObserver(() => {
    if (node.isConnected) return;
    observer.disconnect();
    callback();
  });
  observer.observe(body, { childList: true, subtree: true });
}
