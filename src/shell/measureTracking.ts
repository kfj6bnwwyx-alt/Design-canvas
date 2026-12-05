import { TRACKING_SIZES, type TrackingTable } from './fontTracking.ts';
import { opticalSize } from './zoomStyle.ts';

/** Letters of every width, and spaces, which letter spacing comes after too. */
const SAMPLE = 'Home draft /tagged.html 1280×844 Saved Dec 5, 2026 Mobile';

/**
 * How the board's font is spaced at each size, against how a name drawn at `base` px and scaled is (fontTracking.ts):
 * every sample laid out in one go, off screen, then taken away.
 */
export function measureTracking(doc: Document = document, bases: number[] = [11, 12]): TrackingTable {
  const box = doc.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden;white-space:nowrap;contain:layout';
  const span = (px: number, opsz: number | null) => {
    const s = doc.createElement('span');
    s.textContent = SAMPLE;
    s.style.cssText = `display:block;width:max-content;font-size:${px}px;line-height:1`;
    if (opsz !== null) s.style.fontVariationSettings = `"opsz" ${opsz}`;
    box.append(s);
    return s;
  };
  const pairs = bases.map((base) =>
    TRACKING_SIZES.map((px) => ({ set: span(px, null), drawn: span(base, opticalSize(base, base / px)), px })),
  );
  doc.body.append(box);
  const table: TrackingTable = {};
  bases.forEach((base, i) => {
    const em = pairs[i].map(({ set, drawn, px }) => {
      const wide = (set.getBoundingClientRect().width * base) / px;
      const extra = (wide - drawn.getBoundingClientRect().width) / SAMPLE.length / base;
      return Number.isFinite(extra) ? +extra.toFixed(4) : 0;
    });
    table[base] = { sizes: TRACKING_SIZES, em };
  });
  box.remove();
  return table;
}
