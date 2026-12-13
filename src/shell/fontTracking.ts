// Text on the board is drawn at its own size and scaled back by the zoom (zoomStyle.ts). The system font is spaced by
// the size it's set at, not only by its optical size: set at 2.75px (11px at 4x) it's about 3% wider than at 11px, and
// at 17px (0.65x) about 3% tighter. What it was set at before is measured once (measureTracking.ts) and made up for with
// letter spacing, so a name is as wide on screen as it was at every zoom.

/** How much wider than at `base` px text set at each size is, in em of `base`, once its optical size is made up for. */
export interface Tracking {
  sizes: number[];
  em: number[];
}

/** Per base size: 11px names and asides, 12px notices. */
export type TrackingTable = Record<number, Tracking>;

/** The sizes measured: a base of 11 or 12px at zooms from 0.01 to 4, closely where the spacing changes. */
export const TRACKING_SIZES = [
  2, 2.5, 3, 4, 5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11, 11.5, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
  24, 25, 26, 27, 28, 30, 33, 36, 40, 44, 50, 55, 66, 80, 100, 120, 150, 200, 300, 500, 800, 1200,
];

/** Read off the table between the sizes measured; beyond them, the nearest. */
export function trackingAt({ sizes, em }: Tracking, px: number): number {
  if (sizes.length === 0) return 0;
  if (px <= sizes[0]) return em[0];
  for (let i = 1; i < sizes.length; i++) {
    if (px > sizes[i]) continue;
    const t = (px - sizes[i - 1]) / (sizes[i] - sizes[i - 1]);
    return em[i - 1] + t * (em[i] - em[i - 1]);
  }
  return em[em.length - 1];
}

/** Steps of letter spacing, in em: fine enough not to be seen, few enough that a zoom seldom lays the text out again. */
const STEP = 0.002;

/** The letter spacing that makes text `base` px across on screen as wide as when it was set at `base / z`, or null. */
export function letterSpacing(table: TrackingTable | null, base: number, z: number): number | null {
  const tracking = table?.[base];
  if (!tracking) return null;
  const em = Math.round(trackingAt(tracking, base / z) / STEP) * STEP;
  return Math.abs(em) < STEP / 2 ? null : +em.toFixed(3);
}
