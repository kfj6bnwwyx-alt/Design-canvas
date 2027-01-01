// What on the board keeps its size on screen at any zoom (outlines, handles, lines, a screen's name), written as a few
// rules for the zoom in hand (useZoomStyle.ts). Only these rules change on a zoom, so only what they name is styled
// again: not every element in the world, as an inherited `--z` on it made, nor text set at a new size and laid out
// again every frame. Names and tags are drawn at their own size and scaled back by the zoom, so a zoom moves them
// without laying them out beyond the width they may take.

import {
  DRAWN_LINE,
  HEADING_SIZES,
  HEADING_SPEC,
  type HeadingSize,
  headingFont,
  NAME_ROOM,
  SUB_FLOOR,
  SUB_GAP,
  SUB_RATIO,
  subFont,
} from '../model/headings.ts';
import { yieldRules } from '../model/headingYield.ts';
import { letterSpacing, type TrackingTable } from './fontTracking.ts';

/** The rules, in sheets written apart, so a sheet whose text a zoom doesn't change isn't styled again. */
export interface ZoomSheets {
  /** Widths, outlines, scales: new on every zoom. */
  sizes: string;
  /** How the scaled-back text is cut: new only between the zooms where that changes. */
  optical: string;
}

const num = (n: number) => +n.toFixed(6);

/** World px for `px` screen px at zoom `z`. */
const at = (px: number, z: number) => `${num(px / z)}px`;

/** Drawn at its own size and scaled back by the zoom. */
const unzoom = (z: number) => `scale(${num(1 / z)})`;

/** As wide on screen as the thing it's on, less `less` screen px. */
const widthOnScreen = (z: number, less = 0) => `calc(${num(100 * z)}%${less ? ` - ${less}px` : ''})`;

/** A screen's ring `px` wide on screen, and its shadow (Stage.css). */
const ring = (px: number, z: number) => `0 0 0 ${at(px, z)} var(--device-line), var(--device-shadow)`;

/** An outline `px` wide and `offset` out, on screen. */
const outline = (px: number, offset: number, z: number) =>
  `outline-width: ${at(px, z)}; outline-offset: ${at(offset, z)};`;

/** The optical sizes the system font is cut for, between which its letters and spacing change. */
const OPTICAL_RANGE = { min: 17, max: 28 };

/**
 * Text `px` across on screen was set at `px / z` world px, and `font-optical-sizing: auto` cut it for that size: kept,
 * so a name looks as it did (tighter zoomed out). Rounded, and only within the font's range, so the rule changes, and
 * its text is laid out again, only on a zoom between about 0.4 and 0.65, and by whole steps.
 */
export function opticalSize(px: number, z: number): number | null {
  const size = Math.round(Math.min(OPTICAL_RANGE.max, px / z));
  return size > OPTICAL_RANGE.min ? size : null;
}

/** How text `px` across on screen is cut and spaced, as it was when it was set at `px / z` (fontTracking.ts). */
const optical = (selector: string, px: number, z: number, tracking: TrackingTable | null) => {
  const size = opticalSize(px, z);
  const spacing = letterSpacing(tracking, px, z);
  const rules = [
    size === null ? '' : `font-variation-settings: "opsz" ${size};`,
    spacing === null ? '' : `letter-spacing: ${spacing}em;`,
  ].filter(Boolean);
  return rules.length ? `${selector} { ${rules.join(' ')} }\n` : '';
};

/** Screen px a screen must be across for its name bar to show each part beside the name. */
const LABEL_ROOM = { size: 150, device: 120, heldMark: 90 };

/** Rules for screens narrower than `px` on screen. Their width is in world px, so the bound is too. */
const narrower = (px: number, z: number, rules: string) => `@container screen (width < ${at(px, z)}) { ${rules} }\n`;

/**
 * What a screen's name bar gives up as the screen gets narrow on screen, so the name is the last thing cut: the
 * size, then the device where the page is there to stand in for it, then the held mark.
 */
const labelFit = (z: number) =>
  narrower(LABEL_ROOM.size, z, '.device-label .device-meta { display: none; }') +
  narrower(LABEL_ROOM.device, z, '.device-name:has(+ .device-path) { display: none; }') +
  narrower(LABEL_ROOM.heldMark, z, '.device-held { display: none; }');

/**
 * A heading's type at zoom `z`: its own size on the board while that's more than its floor on screen, the floor from the
 * zoom where it isn't. The floor holds at every zoom the board has, so a heading may grow over what is beside it when the
 * whole board is in view: that's the price of readable, and a heading placed to the left of a row grows leftward
 * instead (`align: 'right'`).
 */
const headingRules = (z: number) =>
  `${HEADING_SIZES.map((size) => headingSizeRules(size, z)).join('')}.heading { --name-room: ${num(NAME_ROOM / z)}px; --sub-read: ${num((SUB_FLOOR * (DRAWN_LINE + SUB_GAP)) / z)}px; }\n.heading.is-selected { ${outline(2, 4, z)} }\n`;

/**
 * One size's type, and for a heading with something above it (`is-capped`, `--reach` and `--fit`, Headings.css) the same
 * stopped where it would cover that, never under a readable size nor under its own (`cappedFont`, headings.ts).
 */
function headingSizeRules(size: HeadingSize, z: number): string {
  const font = num(headingFont(size, z));
  const read = num(SUB_FLOOR / z);
  const capped = `max(${HEADING_SPEC[size].font}px, min(${font}px, max(var(--reach, 0px), var(--fit), ${read}px)))`;
  return `.heading-${size} { font-size: ${font}px; }
.heading-${size} .heading-sub { font-size: ${num(subFont(size, z))}px; }
.heading-${size}.is-capped { font-size: ${capped}; }
.heading-${size}.is-capped .heading-sub { font-size: max(${SUB_RATIO}em, ${read}px); }
`;
}

/** The canvas's own board (Stage.css, Docs.css, Snapshot.css), which the published board's viewer draws with too. */
export function boardSheets(
  z: number,
  tracking: TrackingTable | null = null,
  yields: readonly number[] = [],
): ZoomSheets {
  return {
    sizes: `.device { box-shadow: ${ring(1, z)}; }
.device::before { --edge: ${at(2, z)}; --in: ${at(0.5, z)}; --hair: ${at(0.01, z)}; }
.device.is-selected, .device.is-link-target { box-shadow: ${ring(2, z)}; }
.device-label { transform: ${unzoom(z)}; max-width: ${widthOnScreen(z)}; }
.device-height { transform: scaleY(${num(1 / z)}) translateY(50%); }
.device-snapshot-tag { transform: ${unzoom(z)} translateY(6px); max-width: ${widthOnScreen(z)}; }
.part-on-screen { transform: ${unzoom(z)}; max-width: ${widthOnScreen(z)}; }
.note.is-selected, .note.is-link-target { ${outline(2, 2, z)} }
.doc-card.is-selected, .doc-card.is-link-target { ${outline(2, 2, z)} }
.doc-card-width { transform: scaleX(${num(1 / z)}) translateX(50%); }
.connector-line { stroke-width: ${at(2, z)}; }
.connector-line.is-dashed { stroke-dasharray: ${at(7, z)} ${at(6, z)}; }
.connector-hit { stroke-width: ${at(12, z)}; }
.connector-label { stroke-width: ${at(4, z)}; font-size: ${at(12, z)}; }
.connector-port, .connector-handle { stroke-width: ${at(2, z)}; }
.device-click-again { transform: ${unzoom(z)} translate(-50%, 12px); }
.agent-marker .agent-avatar { transform: ${unzoom(z)}; }
.agent-marker.is-beside .agent-avatar { transform: ${unzoom(z)} translateX(-22px); }
.draw-ghost { outline-width: ${at(2, z)}; }
.draw-ghost-label { transform: ${unzoom(z)} translateY(-6px); }
${headingRules(z)}${yieldRules(yields, z)}${labelFit(z)}`,
    optical: optical('.device-label, .device-snapshot-tag', 11, z, tracking),
  };
}

/** The published board's viewer: the board's rules and its own (viewer.css). */
export function viewerSheets(
  z: number,
  tracking: TrackingTable | null = null,
  yields: readonly number[] = [],
): ZoomSheets {
  const board = boardSheets(z, tracking, yields);
  return {
    sizes: `${board.sizes}.viewer .device.is-open { box-shadow: ${ring(2, z)}; }
.viewer .shield:focus-visible { ${outline(2, 2, z)} }
.viewer .doc-card:focus-visible { ${outline(2, 3, z)} }
.device-aside { transform: ${unzoom(z)} translateY(6px); max-width: ${widthOnScreen(z)}; }
.picture-layer { width: ${widthOnScreen(z)}; height: ${widthOnScreen(z)}; transform: ${unzoom(z)}; }
.device-notice { transform: translate(-50%, -50%) ${unzoom(z)}; max-width: min(280px, ${widthOnScreen(z * 0.92)}); }
`,
    optical: board.optical + optical('.device-aside', 11, z, tracking) + optical('.device-notice', 12, z, tracking),
  };
}
