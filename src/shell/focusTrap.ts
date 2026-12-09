// Tab stays inside an open dialog: past its last control it goes to its first, and back, so the focus never reaches
// the toolbar and panel behind it, where the board's keys would act.

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

/**
 * Whether `el` is inside text being edited: Tab doesn't stop at a link there, and whatever is in it counts as the
 * editor, which is the stop.
 */
function inEditable(el: HTMLElement): boolean {
  return !!el.parentElement?.closest('[contenteditable="true"]');
}

/** The controls Tab stops at inside `root`, in order. */
export function tabStops(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el.getClientRects().length > 0 && !inEditable(el),
  );
}

/**
 * Where Tab should put the focus to keep it in: the first stop from the last one (the last from the first with
 * Shift), or from anywhere that is no stop of the dialog. Null leaves the browser to move it.
 */
export function tabTarget(stops: readonly HTMLElement[], active: Element | null, shift: boolean): HTMLElement | null {
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (!first || !last) return null;
  const inside = stops.some((s) => s === active || s.contains(active));
  if (!inside) return shift ? last : first;
  const at = (stop: HTMLElement) => stop === active || stop.contains(active);
  if (shift) return at(first) ? last : null;
  return at(last) ? first : null;
}

/** Keep a Tab press inside `root`. Returns whether it moved the focus itself. */
export function keepTabIn(
  root: HTMLElement,
  e: { key: string; shiftKey: boolean; defaultPrevented: boolean },
): boolean {
  if (e.key !== 'Tab' || e.defaultPrevented) return false;
  const stops = tabStops(root);
  // With nothing to stop at, the dialog itself keeps the focus.
  const to = stops.length ? tabTarget(stops, document.activeElement, e.shiftKey) : root;
  if (!to) return false;
  to.focus();
  return true;
}
