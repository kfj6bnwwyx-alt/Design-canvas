// Painting over what a page marks private while its picture is taken (SPEC.md, "What is left out of a copy of a page"),
// in the browser that takes it (server/screenshot.ts) and never in a screen. What is marked isn't drawn at all, by a
// style of its own that a page's `!important` can't beat, and a plain grey box is drawn where it stood. All of it is
// taken off again after the picture.

import type { EmptyFields, PrivateCover } from '../shared/privacy.ts';
import { filled, isEmptied, LATE_FIELDS, NO_TYPING, writtenIn } from './coverFields.ts';
import { openRootsIn } from './openRoots.ts';
import { markedPrivate, privateSelector, underPrivate } from './pagePrivate.ts';

/** The grey a covered part is drawn in: plainly a cover on a light page and on a dark one. */
const COVER = '#9aa0a6';

/**
 * Not drawn: `opacity` for whatever paints in it, `visibility` for what `opacity` doesn't reach (an SVG's `tspan`, text
 * in a box with `display: contents`), and no transition or animation, which would win over both. A marked `body` has
 * its background drawn by the page's canvas, so that goes too.
 */
const HIDE = [
  ['transition', 'none'],
  ['animation', 'none'],
  ['opacity', '0'],
  ['visibility', 'hidden'],
  ['background', 'none'],
] as const;

/** A child can ask to be visible in a hidden parent, and these are drawn outside of it, so each is hidden by itself. */
const ESCAPES = ':modal, :popover-open';

type Styled = Element & ElementCSSInlineStyle;
type Box = { left: number; top: number; right: number; bottom: number };

const rootsOf = (doc: Document): (Document | ShadowRoot)[] => [doc, ...openRootsIn(doc.documentElement)];

/** A list draws the text of an option that is chosen itself, so a marked option covers its list. */
const drawnBy = (el: Element): Element => el.closest('select') ?? el;

/** The marked elements of a page, in its open shadow roots too, those in another marked one left out. */
function marked(doc: Document): Element[] {
  const selector = privateSelector();
  const all = rootsOf(doc).flatMap((root) => [...root.querySelectorAll(selector)].filter(markedPrivate).map(drawnBy));
  return [...new Set(all)].filter((el) => {
    const up = el.parentElement ?? hostOf(el);
    return !up || !underPrivate(up);
  });
}

function hostOf(el: Element): Element | null {
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/** What is in an element, and in the components in it, that is drawn apart from it, over the page. */
const apartIn = (el: Element): Element[] =>
  [el, ...openRootsIn(el)].flatMap((root) => [...root.querySelectorAll(ESCAPES)]);

/** What has to be hidden for a marked element not to be drawn: it, and whatever in it is drawn apart from it. */
function partsOf(el: Element): Styled[] {
  // A box of its own is all a child needs to be drawn when its parent has none.
  const children = getComputedStyle(el).display === 'contents' ? [...el.children].flatMap(partsOf) : [];
  return [el, ...apartIn(el), ...children].filter((e): e is Styled => 'style' in e);
}

/** Where an element is drawn: its own box, or that of what is in it. */
function boxOf(el: Element): Box {
  if (getComputedStyle(el).display !== 'contents') return el.getBoundingClientRect();
  const range = el.ownerDocument.createRange();
  range.selectNodeContents(el);
  return range.getBoundingClientRect();
}

/** The part of a box that what it is in doesn't clip. */
function shownPart(el: Element): Box {
  const { left, top, right, bottom } = boxOf(el);
  const box = { left, top, right, bottom };
  for (let up = el.parentElement ?? hostOf(el); up?.parentElement; up = up.parentElement ?? hostOf(up)) {
    if (getComputedStyle(up).overflow === 'visible' || up === el.ownerDocument.body) continue;
    const by = up.getBoundingClientRect();
    box.left = Math.max(box.left, by.left);
    box.top = Math.max(box.top, by.top);
    box.right = Math.min(box.right, by.right);
    box.bottom = Math.min(box.bottom, by.bottom);
  }
  return box;
}

/** Whether something else is drawn over the middle of a box, such as a dialog: then its cover would hide that. */
function isBehind(el: Element, box: Box): boolean {
  const at = el.ownerDocument.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
  if (!at) return false; // Outside the window, where nothing can be asked.
  // A dialog over the page is over its cover as well, and what its backdrop dims still shows.
  if (at.closest(ESCAPES) && !el.closest(ESCAPES)) return false;
  const host = el.getRootNode() instanceof ShadowRoot ? hostOf(el) : null;
  return !el.contains(at) && !at.contains(el) && !(host && (host === at || at.contains(host)));
}

/** Whether an element is drawn; one that has no box of its own is where what is in it is. */
function shows(el: Element): boolean {
  if (getComputedStyle(el).display === 'contents')
    return getComputedStyle(el).visibility === 'visible' && (!el.parentElement || shows(el.parentElement));
  return !el.checkVisibility || el.checkVisibility({ visibilityProperty: true });
}

/** The marked elements that show, with where: those not shown need no cover drawn. */
const shownAt = (els: Element[]): Box[] =>
  els.flatMap((el) => {
    const box = shownPart(el);
    return shows(el) && box.right - box.left >= 1 && box.bottom - box.top >= 1 && !isBehind(el, box) ? [box] : [];
  });

/** The boxes, in a layer whose own place is measured, so it lands right whatever the page's root is laid out as. */
function drawCovers(doc: Document, boxes: Box[]): Element {
  const layer = doc.createElement('canvas-private-cover');
  layer.style.cssText =
    'all:initial!important;position:absolute!important;left:0!important;top:0!important;z-index:2147483647!important;pointer-events:none!important';
  doc.documentElement.appendChild(layer);
  const from = layer.getBoundingClientRect();
  for (const { left, top, right, bottom } of boxes) {
    const cover = doc.createElement('canvas-private-cover');
    cover.style.cssText =
      `all:initial!important;position:absolute!important;background:${COVER}!important;border-radius:2px!important;` +
      `left:${left - from.left}px!important;top:${top - from.top}px!important;` +
      `width:${right - left}px!important;height:${bottom - top}px!important`;
    layer.appendChild(cover);
  }
  return layer;
}

/** Put a rule in every tree of the page; returns what takes it off. */
function ruleIn(doc: Document, css: string): () => void {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  const roots = rootsOf(doc);
  for (const root of roots) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  return () => {
    for (const root of roots) root.adoptedStyleSheets = root.adoptedStyleSheets.filter((s) => s !== sheet);
  };
}

type Look = readonly (readonly [string, string])[];
const block = (look: Look): string => `{${look.map(([p, v]) => `${p}:${v}!important`).join(';')}}`;

/**
 * For what the page adds between the cover and the picture, and for what a stylesheet writes beside a marked part: in one
 * with no box of its own, that is drawn whatever the part's opacity.
 */
const lateRules = (fields: EmptyFields): string => {
  const marks = `:is(${privateSelector()})`;
  const written = [marks, `${marks} *`].flatMap((s) => [`${s}::before`, `${s}::after`]);
  return privateSelector() + block(HIDE) + written.join(',') + block(HIDE) + LATE_FIELDS[fields] + block(NO_TYPING);
};

/** Give an element a look; returns what puts its own style back, as it was written. */
function dress(el: Styled, look: Look): () => void {
  const was = el.getAttribute('style');
  for (const [prop, value] of look) el.style.setProperty(prop, value, 'important');
  return () => (was === null ? el.removeAttribute('style') : el.setAttribute('style', was));
}

const isHidden = (el: Element): boolean => {
  const { display, opacity, visibility } = getComputedStyle(el);
  return display === 'none' || (opacity === '0' && visibility !== 'visible');
};

/** Cover everything a page marks private, and what the project names (`leaveOut`), and draw `fields` with nothing in them. */
export function coverPrivate(fields: EmptyFields = 'secret', doc: Document = document): PrivateCover {
  const els = marked(doc);
  const boxes = shownAt(els.flatMap((el) => [el, ...apartIn(el)]));
  const typed = filled(rootsOf(doc), fields) as Styled[];
  const undo = [
    ...els.flatMap(partsOf).map((el) => dress(el, HIDE)),
    ...typed.map((el) => dress(el, NO_TYPING)),
    ...typed.flatMap(writtenIn).map((el) => dress(el as Styled, HIDE)),
  ];
  const showLate = ruleIn(doc, lateRules(fields));
  const layer = boxes.length ? drawCovers(doc, boxes) : null;
  return {
    count: boxes.length,
    fields: typed.filter(shows).length,
    any: els.length + typed.length > 0,
    holds: () => marked(doc).flatMap(partsOf).every(isHidden) && filled(rootsOf(doc), fields).every(isEmptied),
    off: () => {
      // The page's own transitions would bring it back slowly, and it is read next (collect in capture.ts).
      const move = ruleIn(doc, '*{transition:none!important}');
      layer?.remove();
      showLate();
      // The last first: an element hidden twice gets its first style back.
      for (const back of undo.reverse()) back();
      void doc.documentElement.offsetHeight;
      move();
    },
  };
}

/** For selectors written as anchors are (`host >>> inner`), whether the element each finds is private. */
export function arePrivate(selectors: string[], doc: Document = document): boolean[] {
  return selectors.map((selector) => {
    try {
      let root: ParentNode | null = doc;
      let el: Element | null = null;
      for (const part of selector.split(' >>> ')) {
        el = root?.querySelector(part) ?? null;
        root = el?.shadowRoot ?? null;
      }
      return !!el && underPrivate(el);
    } catch {
      return false;
    }
  });
}
