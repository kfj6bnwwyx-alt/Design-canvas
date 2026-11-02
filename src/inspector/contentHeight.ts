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

/** Time for a burst of layout changes, or the frame's own resize, to settle. */
const SETTLE = 150;

/** Report the content's height when it or the window changes. Returns a way to ask for a report regardless. */
export function watchContentHeight(report: (height: number, viewport: number) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = '';
  const measure = (always: boolean) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const height = contentHeight();
      const viewport = window.innerHeight;
      const now = `${height} ${viewport}`;
      if (!always && now === last) return;
      last = now;
      report(height, viewport);
    }, SETTLE);
  };
  const changed = () => measure(false);
  const observer = new ResizeObserver(changed);
  observer.observe(document.documentElement);
  if (document.body) observer.observe(document.body);
  window.addEventListener('resize', changed);
  return () => measure(true);
}
