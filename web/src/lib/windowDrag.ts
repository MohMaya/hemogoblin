export const DRAG_REGION_SELECTOR = '[data-linetap-drag="true"]';
export const INTERACTIVE_EXCLUDE_SELECTOR =
  'button, a, input, select, textarea, label, [role="button"], [role="switch"], [role="tab"], [role="menuitem"], [role="combobox"], [contenteditable="true"], [data-linetap-no-drag="true"]';

export interface ClosestCapable {
  closest(selector: string): unknown | null;
}

export function isWindowDragTarget(target: EventTarget | ClosestCapable | null): boolean {
  if (target === null) return false;

  let el: ClosestCapable | null = null;
  if (typeof Element !== 'undefined' && target instanceof Element) {
    el = target;
  } else if (
    typeof Node !== 'undefined' &&
    target instanceof Node &&
    target.parentElement !== null
  ) {
    el = target.parentElement;
  } else if ('closest' in target && typeof target.closest === 'function') {
    el = target;
  }

  if (el === null) return false;
  return (
    el.closest(DRAG_REGION_SELECTOR) !== null &&
    el.closest(INTERACTIVE_EXCLUDE_SELECTOR) === null
  );
}

export function installNativeWindowDrag(): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = window.webkit?.messageHandlers?.linetapWindow;
  if (!handler || typeof handler.postMessage !== 'function') {
    return () => {};
  }
  const post = handler.postMessage.bind(handler);

  const onMouseDown = (ev: MouseEvent) => {
    if (ev.button !== 0) return;
    if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;
    if (!isWindowDragTarget(ev.target)) return;

    ev.preventDefault();
    if (ev.detail >= 2) {
      void post('dblclick').catch(() => {});
    } else if (ev.detail === 1) {
      void post('drag').catch(() => {});
    }
  };

  window.addEventListener('mousedown', onMouseDown, { capture: true });
  return () => {
    window.removeEventListener('mousedown', onMouseDown, { capture: true });
  };
}
