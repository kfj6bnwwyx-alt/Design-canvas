// Where an element's box and name tag are drawn over a saved picture. Everything here is in px as the person sees
// them: the layer is drawn at the board's zoom and scaled back by it (`.picture-layer`), so a line is 1px and the tag
// 11px at any zoom, as in the inspector's own overlay, and the browser doesn't round a thin line to nothing. So `scale`
// is the picture's px to the page's: the board's zoom times the screen's px per picture px.

import type { ElementSnapshot, Rect } from '../shared/protocol.ts';
import type { Size } from './pictureSpot.ts';

/** The tag's height and its gap from the box, in px on the screen as the person sees it. */
const TAG_HEIGHT = 18;
const TAG_ABOVE = 20;
const TAG_GAP = 2;

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A recorded box (picture px) as a box in px as seen. */
export const boxOf = (rect: Rect, scale: number): Box => ({
  left: rect.x * scale,
  top: rect.y * scale,
  width: rect.width * scale,
  height: rect.height * scale,
});

const sideOf = (el: ElementSnapshot, name: 'margin' | 'padding', scale: number): [number, number, number, number] =>
  (['top', 'right', 'bottom', 'left'] as const).map((s) => {
    const v = Number.parseFloat(el.styles[`${name}-${s}`]);
    return Number.isFinite(v) ? Math.max(v, 0) * scale : 0;
  }) as [number, number, number, number];

/** A box with these widths of border, as CSS writes them. */
export const widths = (w: number[]): string => w.map((v) => `${v}px`).join(' ');

export interface Bands {
  margin: { box: Box; widths: [number, number, number, number] };
  padding: { box: Box; widths: [number, number, number, number] };
}

/** The bands the inspector draws round what's selected: margin outside its box, padding inside it. */
export function bandsOf(el: ElementSnapshot, scale: number): Bands {
  const box = boxOf(el.rect, scale);
  const m = sideOf(el, 'margin', scale);
  const p = sideOf(el, 'padding', scale);
  return {
    margin: {
      box: {
        left: box.left - m[3],
        top: box.top - m[0],
        width: box.width + m[1] + m[3],
        height: box.height + m[0] + m[2],
      },
      widths: m,
    },
    padding: { box, widths: p },
  };
}

/** What the tag says: the element's name and its size, as the inspector writes them. */
export function tagText(el: ElementSnapshot): string {
  const id = /^#([^\s>]+)$/.exec(el.selector.split(' >>> ').at(-1) ?? '')?.[1];
  const classes = el.classes
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((c) => `.${c}`)
    .join('');
  return `${el.tag}${id ? `#${id}` : ''}${classes}  ${Math.round(el.rect.width)}×${Math.round(el.rect.height)}`;
}

/** Where the tag goes: above the box when there's room, as the inspector puts it, else just below, and kept on the screen. */
export function tagSpot(box: Box, screen: Size): { left: number; top: number } {
  const top = box.top >= TAG_ABOVE ? box.top - TAG_ABOVE : box.top + box.height + TAG_GAP;
  return {
    left: Math.max(box.left, 0),
    top: Math.min(Math.max(top, 0), Math.max(screen.height - TAG_HEIGHT, 0)),
  };
}
