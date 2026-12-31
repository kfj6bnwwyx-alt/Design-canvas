// What the panel shows for an inspected element, as text: nothing on a published board can be changed. Colours read
// as the shell's panel reads them. A published board carries no project scale, so a value is shown as the page computed
// it, with the design token and the class that set it beside it when the page said (`tokens`, `setBy`), and the
// element's own classes listed.

import { deviceOf, type FrameModel } from '../model/board.ts';
import { compactRgb, isTransparent, parseColor } from '../model/colors.ts';
import { boundedNames } from '../shared/elementMap.ts';
import { saysPrivate } from '../shared/privacy.ts';
import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import type { ScreenSource } from '../shared/published.ts';
import { elementName } from '../shell/names.ts';
import { optionsOf } from '../shell/styleProps.ts';
import { recordedText } from './dateText.ts';
import { canvasPage } from './screenPage.ts';

export interface PanelRow {
  label: string;
  /** The CSS property, for a tooltip. */
  prop: StyleProp | 'fill' | 'stroke';
  value: string;
  /** What set the value: the design token (`--space-4`) and the class (`.p-3`) it comes from, when the page says. */
  from?: string;
  /** A colour to show beside it, readable by CSS; absent when it isn't a colour or can't be read. */
  swatch?: string;
}

export interface Sides {
  top: string;
  right: string;
  bottom: string;
  left: string;
}

/** What set each side of a ring, where the page said. */
export type SideNames = Partial<Record<keyof Sides, string>>;

type Ring = 'margin' | 'padding';

export interface ElementPanel {
  /** Its copyable name (SPEC.md section 1b). */
  name: string;
  /** `button.primary`: its tag and first class. */
  label: string;
  size: string;
  /** From the root down to the element itself. */
  crumbs: string[];
  box: {
    margin: Sides;
    padding: Sides;
    width: string;
    height: string;
    /** What set each side, for its tooltip. */
    sideFrom: Record<Ring, SideNames>;
    /** Each ring's names in a line (`.p-4`, or `top .pt-1, right and left .px-6`), when the page said any. */
    from: Partial<Record<Ring | 'size', string>>;
  };
  type: PanelRow[];
  fill: PanelRow[];
  layout: PanelRow[];
  classes: string[];
  selector: string;
  /** The page marks it private: the board has where it is and how it's laid out, and nothing it says. */
  isPrivate: boolean;
}

/** A length as people read it: `16px` stays, `16.6667px` rounds, and a keyword (`normal`, `auto`) stays as it is. */
export function tidyLength(value: string): string {
  const m = /^(-?\d*\.?\d+)px$/.exec(value.trim());
  return m ? `${Math.round(Number(m[1]) * 100) / 100}px` : value;
}

/** A length's number for the box figure: `16px` as `16`; `auto` and the like as they are. */
export const boxNumber = (value: string): string => tidyLength(value).replace(/px$/, '');

/** A colour as the shell's panel writes it: `None` for transparent, `#1f6feb` or `rgba()` when it can, else as given. */
export const colorText = (value: string): string => (isTransparent(value) ? 'None' : (compactRgb(value) ?? value));

/** A colour CSS can paint a swatch with, built from its channels so nothing a page wrote is passed on as it is. */
export function swatchOf(value: string): string | undefined {
  const c = parseColor(value);
  if (!c) return undefined;
  const ch = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `rgba(${ch(c.r)}, ${ch(c.g)}, ${ch(c.b)}, ${Math.max(0, Math.min(1, c.a))})`;
}

/** A keyword with the panel's name for it, when it has one: `flex-start` reads as the shell's label does. */
const keyword = (prop: StyleProp, value: string): string => optionsOf(prop)[value] ?? value;

const row = (label: string, prop: StyleProp, value: string): PanelRow => ({ label, prop, value });

/** `--accent · .btn`: what set each prop's value, as untrusted text a page's inspector sent, kept short. */
function namesBy(el: ElementSnapshot): Partial<Record<StyleProp, string>> {
  const { tokens, setBy } = boundedNames(el.tokens, el.setBy);
  const out: Partial<Record<StyleProp, string>> = {};
  for (const prop of Object.keys({ ...tokens, ...setBy }) as StyleProp[]) {
    const names = [tokens?.[prop], setBy?.[prop] && `.${setBy[prop]}`].filter(Boolean);
    out[prop] = names.join(' · ');
  }
  return out;
}

/** The rows with what set each one's value beside it. */
function named(rows: PanelRow[], by: Partial<Record<StyleProp, string>>): PanelRow[] {
  return rows.map((r) => (r.prop in by ? { ...r, from: by[r.prop as StyleProp] } : r));
}
const colorRow = (label: string, prop: PanelRow['prop'], value: string): PanelRow => {
  const swatch = isTransparent(value) ? undefined : swatchOf(value);
  return { label, prop, value: colorText(value), ...(swatch && { swatch }) };
};

const SIDE_ORDER = ['top', 'right', 'bottom', 'left'] as const;

/** What set each side of a ring, from the names the page sent. */
const sideNames = (by: Partial<Record<StyleProp, string>>, ring: Ring): SideNames =>
  Object.fromEntries(SIDE_ORDER.flatMap((side) => (by[`${ring}-${side}`] ? [[side, by[`${ring}-${side}`]]] : [])));

/** `top`, `right and left`, `top, right and bottom`. */
const sideList = (names: string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** A ring's names in one line: the name alone when it set all four sides, else each name after the sides it set. */
export function ringLine(names: SideNames): string | undefined {
  const groups = new Map<string, string[]>();
  for (const side of SIDE_ORDER) {
    const name = names[side];
    if (name) groups.set(name, [...(groups.get(name) ?? []), side]);
  }
  if (groups.size === 0) return undefined;
  const [only] = groups;
  if (groups.size === 1 && only[1].length === 4) return only[0];
  return [...groups].map(([name, at]) => `${sideList(at)} ${name}`).join(', ');
}

/** What set the width and height: the name alone when one set both, else each after its side. */
export function sizeLine(width: string | undefined, height: string | undefined): string | undefined {
  if (width && width === height) return width;
  const parts = [width && `width ${width}`, height && `height ${height}`].filter(Boolean);
  return parts.length ? parts.join(', ') : undefined;
}

function boxFrom(by: Partial<Record<StyleProp, string>>): Pick<ElementPanel['box'], 'sideFrom' | 'from'> {
  const sideFrom = { margin: sideNames(by, 'margin'), padding: sideNames(by, 'padding') };
  const margin = ringLine(sideFrom.margin);
  const padding = ringLine(sideFrom.padding);
  const size = sizeLine(by.width, by.height);
  return { sideFrom, from: { ...(padding && { padding }), ...(margin && { margin }), ...(size && { size }) } };
}

const sides = (el: ElementSnapshot, name: Ring): Sides => ({
  top: boxNumber(el.styles[`${name}-top`]),
  right: boxNumber(el.styles[`${name}-right`]),
  bottom: boxNumber(el.styles[`${name}-bottom`]),
  left: boxNumber(el.styles[`${name}-left`]),
});

function typeRows(el: ElementSnapshot): PanelRow[] {
  const s = el.styles;
  const weight = s['font-weight'];
  const named = optionsOf('font-weight')[weight];
  return [
    row('Size', 'font-size', tidyLength(s['font-size'])),
    row('Line height', 'line-height', tidyLength(s['line-height'])),
    row('Weight', 'font-weight', named && named !== weight ? `${weight} · ${named}` : weight),
    row('Align', 'text-align', keyword('text-align', s['text-align'])),
    colorRow('Colour', 'color', s.color),
  ];
}

function fillRows(el: ElementSnapshot): PanelRow[] {
  // A shape inside an svg is painted by its fill and stroke, not a background.
  if (el.paint) {
    const paint = (value: string) => (value === 'none' ? 'transparent' : value);
    return [colorRow('Fill', 'fill', paint(el.paint.fill)), colorRow('Stroke', 'stroke', paint(el.paint.stroke))];
  }
  const s = el.styles;
  const opacity = Number.parseFloat(s.opacity);
  return [
    colorRow('Fill', 'background-color', s['background-color']),
    row('Radius', 'border-radius', tidyLength(s['border-radius'])),
    row('Opacity', 'opacity', `${Math.round((Number.isFinite(opacity) ? opacity : 1) * 100)}%`),
  ];
}

function layoutRows(el: ElementSnapshot): PanelRow[] {
  const s = el.styles;
  const rows = [row('Display', 'display', keyword('display', el.display))];
  if (/flex/.test(el.display))
    rows.push(row('Direction', 'flex-direction', keyword('flex-direction', s['flex-direction'])));
  if (/flex|grid/.test(el.display)) {
    rows.push(
      row('Align', 'align-items', keyword('align-items', s['align-items'])),
      row('Justify', 'justify-content', keyword('justify-content', s['justify-content'])),
      row('Gap', 'gap', s.gap.split(' ').map(tidyLength).join(' ')),
    );
  }
  return rows;
}

const firstClass = (classes: string) => classes.split(/\s+/).find(Boolean);

/** Everything the panel shows for an element on a screen of this device. */
export function elementPanel(el: ElementSnapshot, page: string, device: string): ElementPanel {
  const by = namesBy(el);
  const first = firstClass(el.classes);
  const label = el.tag + (first ? `.${first}` : '');
  return {
    name: elementName(el.text, el.tag, el.classes, page, device),
    label,
    size: `${Math.round(el.rect.width)}×${Math.round(el.rect.height)}`,
    crumbs: [...el.ancestors, label],
    box: {
      margin: sides(el, 'margin'),
      padding: sides(el, 'padding'),
      width: String(Math.round(el.rect.width)),
      height: String(Math.round(el.rect.height)),
      ...boxFrom(by),
    },
    type: named(typeRows(el), by),
    fill: named(fillRows(el), by),
    layout: named(layoutRows(el), by),
    classes: el.classes.split(/\s+/).filter(Boolean),
    selector: el.selector,
    isPrivate: saysPrivate(el.html),
  };
}

/** The panel for what's picked on the board, read the same whether it came from an inspector or a picture's file. */
export function panelFor(
  picked: { screen: string; element: ElementSnapshot } | null,
  frames: FrameModel[],
  sources: Record<string, ScreenSource>,
): ElementPanel | null {
  const frame = picked && frames.find((f) => f.id === picked.screen);
  if (!picked || !frame) return null;
  const page = canvasPage(frame, sources[frame.id], picked.element.page);
  return elementPanel(picked.element, page, deviceOf(frame).name);
}

/**
 * What to say about where an element's values come from, when that isn't a page running now: a picture's are the ones
 * recorded when it was taken.
 */
export function pictureNote(
  picked: { screen: string; from: 'inspector' | 'picture' } | null,
  sources: Record<string, ScreenSource>,
  cut: (screen: string) => boolean = () => false,
): string | null {
  const source = picked?.from === 'picture' ? sources[picked.screen] : undefined;
  if (!picked || source?.kind !== 'image') return null;
  const when = recordedText(source.capturedAt);
  return cut(picked.screen) ? [when, CUT_NOTE].filter(Boolean).join(' ') : when;
}

/** Said of a picture of a page with more elements than its file holds. */
export const CUT_NOTE = 'Some small elements on this page weren’t recorded, so a click there picks what holds them.';
