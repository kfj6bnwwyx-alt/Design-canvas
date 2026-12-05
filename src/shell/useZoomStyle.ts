import { useLayoutEffect, useRef } from 'react';
import type { TrackingTable } from './fontTracking.ts';
import { measureTracking } from './measureTracking.ts';
import type { ZoomSheets } from './zoomStyle.ts';

const NAMES = ['sizes', 'optical'] as const;

/**
 * Keeps the rules `sheetsFor` writes for zoom `z` in stylesheets of their own (zoomStyle.ts), each written again only
 * when its text changes, before the frame is drawn.
 */
export function useZoomStyle(z: number, sheetsFor: (z: number, tracking: TrackingTable) => ZoomSheets): void {
  const sheets = useRef<Map<keyof ZoomSheets, HTMLStyleElement>>(new Map());
  // How the font is spaced at each size: measured once, as the board is first drawn.
  const tracking = useRef<TrackingTable | null>(null);
  useLayoutEffect(() => {
    const made = sheets.current;
    for (const name of NAMES) {
      const el = document.createElement('style');
      el.dataset.canvasZoom = name;
      document.head.append(el);
      made.set(name, el);
    }
    return () => {
      for (const el of made.values()) el.remove();
      made.clear();
    };
  }, []);
  useLayoutEffect(() => {
    tracking.current ??= measureTracking();
    const rules = sheetsFor(z, tracking.current);
    for (const [name, el] of sheets.current) if (el.textContent !== rules[name]) el.textContent = rules[name];
  }, [z, sheetsFor]);
}
