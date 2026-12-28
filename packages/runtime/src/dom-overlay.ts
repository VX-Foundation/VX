// Behaviour shared by panels that cover the page: scroll blocking, focus containment and removal tracking.

export const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
interface ScrollLock { overlays: Set<HTMLElement>; release: () => void }
const scrollLocks = new WeakMap<Document, ScrollLock>();
const SCROLL_KEYS = new Set([' ', 'PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown']);
const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';

/** Whether `element` scrolls vertically and still has room to move in the direction of `delta` (0 = either). */
function canScroll(element: HTMLElement, delta: number): boolean {
  if (element.scrollHeight <= element.clientHeight) return false;
  const overflow = element.ownerDocument.defaultView?.getComputedStyle(element).overflowY;
  if (overflow !== 'auto' && overflow !== 'scroll') return false;
  if (delta < 0) return element.scrollTop > 0;
  if (delta > 0) return Math.ceil(element.scrollTop + element.clientHeight) < element.scrollHeight;
  return true;
}

/** Whether the event happens in a part of an open overlay that can scroll by itself. */
function scrollsInsideOverlay(lock: ScrollLock, target: EventTarget | null, delta: number): boolean {
  let element = target instanceof HTMLElement ? target : null;
  const overlay = [...lock.overlays].find((entry) => element !== null && entry.contains(element));
  if (!overlay) return false;
  while (element) {
    if (canScroll(element, delta)) return true;
    if (element === overlay) return false;
    element = element.parentElement;
  }
  return false;
}

function installScrollLock(doc: Document): ScrollLock {
  const lock: ScrollLock = { overlays: new Set(), release: () => undefined };
  const onWheel = (event: WheelEvent): void => {
    if (!event.ctrlKey && !scrollsInsideOverlay(lock, event.target, event.deltaY)) event.preventDefault();
  };
  const onTouchMove = (event: TouchEvent): void => {
    if (event.touches.length === 1 && !scrollsInsideOverlay(lock, event.target, 0)) event.preventDefault();
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || !SCROLL_KEYS.has(event.key) || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    // Typing, moving the caret and choosing an option keep working; Space still activates a button or a link.
    if (target?.closest(EDITABLE_SELECTOR)) return;
    if (event.key === ' ' && target?.closest(FOCUSABLE_SELECTOR)) return;
    const delta = event.key === 'PageUp' || event.key === 'Home' || event.key === 'ArrowUp' || (event.key === ' ' && event.shiftKey) ? -1 : 1;
    if (!scrollsInsideOverlay(lock, target, delta)) event.preventDefault();
  };
  doc.addEventListener('wheel', onWheel, { passive: false });
  doc.addEventListener('touchmove', onTouchMove, { passive: false });
  doc.addEventListener('keydown', onKeyDown);
  lock.release = () => {
    doc.removeEventListener('wheel', onWheel);
    doc.removeEventListener('touchmove', onTouchMove);
    doc.removeEventListener('keydown', onKeyDown);
  };
  return lock;
}

/**
 * Stops the page behind `overlay` from scrolling; the returned function gives the scrolling back.
 * The page keeps its scrollbar and its layout: only the wheel, touch and keyboard scrolling that
 * would move the page is cancelled. Content inside the overlay that scrolls by itself keeps scrolling.
 */
export function lockPageScroll(overlay: HTMLElement): () => void {
  const doc = overlay.ownerDocument;
  if (!doc || typeof doc.addEventListener !== 'function') return () => undefined;
  const lock = scrollLocks.get(doc) ?? installScrollLock(doc);
  scrollLocks.set(doc, lock);
  lock.overlays.add(overlay);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    lock.overlays.delete(overlay);
    if (lock.overlays.size > 0) return;
    lock.release();
    scrollLocks.delete(doc);
  };
}

const pressTracking = new WeakSet<Document>();
const lastPresses = new WeakMap<Document, { element: HTMLElement; at: number }>();

/**
 * Remembers the focusable element that was last pressed. Some browsers (Safari) do not focus a
 * button when it is clicked, so the element that opened an overlay cannot be read from the focus.
 */
export function rememberPresses(doc: Document): void {
  if (pressTracking.has(doc)) return;
  pressTracking.add(doc);
  doc.addEventListener('pointerdown', (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>(FOCUSABLE_SELECTOR) : null;
    if (target) lastPresses.set(doc, { element: target, at: Date.now() });
  }, true);
}

// Server-rendered widgets are adopted without being created again, so the page's own document is
// tracked from the start; other documents are tracked when their first widget is created.
if (typeof document !== 'undefined') rememberPresses(document);

/** The element to give the focus back to when an overlay opened now is closed. */
export function overlayOpener(doc: Document): HTMLElement | null {
  const active = doc.activeElement;
  if (active instanceof HTMLElement && active !== doc.body) return active;
  const pressed = lastPresses.get(doc);
  return pressed && Date.now() - pressed.at < 2000 ? pressed.element : null;
}

/**
 * A panel that covers the page (Drawer): takes the focus when it appears, keeps Tab inside it,
 * blocks the scrolling behind it, and hands the focus back when it leaves the page.
 */
export function installOverlayPanel(node: HTMLElement): void {
  if (!node.isConnected) return;
  const doc = node.ownerDocument;
  const previous = overlayOpener(doc);
  const unlock = lockPageScroll(node);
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
