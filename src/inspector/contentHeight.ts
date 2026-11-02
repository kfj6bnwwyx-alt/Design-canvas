/**
 * How tall the page's content is. Not the document's scrollHeight: that's never less than the frame, so a frame
 * could grow to fit but never shrink. Overlays are `fixed`, and don't count.
 */
export function contentHeight(): number {
  const body = document.body;
  if (!body) return 0;
  let bottom = 0;
  for (const el of Array.from(body.children)) {
    if (getComputedStyle(el).position === 'fixed') continue;
    bottom = Math.max(bottom, el.getBoundingClientRect().bottom);
  }
  const { marginBottom, paddingBottom } = getComputedStyle(body);
  return Math.ceil(
    bottom + window.scrollY + (Number.parseFloat(marginBottom) || 0) + (Number.parseFloat(paddingBottom) || 0),
  );
}
