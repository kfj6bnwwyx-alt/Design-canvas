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

/**
 * When, after the page loads, the height is looked at again whether or not the browser said anything. A
 * cross-origin frame that's out of view gets few or no ResizeObserver callbacks (none or one, where in view there are
 * two), while its page goes on loading and growing; its timers run at their usual rate, and a forced layout still
 * gives the height. The last is
 * far enough out for a page that loads its content slowly, and the schedule is short so a quiet page costs nothing.
 */
export const LATE_LOOKS = [1000, 3000, 7000, 15000, 30000, 60000];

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
  for (const at of LATE_LOOKS) setTimeout(changed, at);
  const observer = new ResizeObserver(changed);
  observer.observe(document.documentElement);
  if (document.body) observer.observe(document.body);
  window.addEventListener('resize', changed);
  return () => measure(true);
}
