import type { Corner } from '../shared/corners.ts';
import { NAME_PROPS } from '../shared/elementMap.ts';
import { type ElementSnapshot, type NameProp, STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';
import { visibleShadow } from '../shared/shadow.ts';
import { isSourcePlace, SOURCE_ATTRIBUTE } from '../shared/sourcePlace.ts';
import { stableClassNames } from '../shared/stateClasses.ts';
import { clip, ELEMENT_TEXT_LIMIT } from '../shared/text.ts';
import { resolveColor } from './colorTokens.ts';
import { contentsOf } from './contents.ts';
import { inLayer } from './inLayer.ts';
import { partsAround } from './partTokens.ts';
import { selectorFor } from './selectorFor.ts';
import { classesSetting } from './setByClass.ts';
import { describeLikeness } from './similarMarks.ts';
import { unreadableHosts } from './unreadableSheets.ts';
import { real } from './unshadowed.ts';
import { cornerTokensOf, fontTokenOf, MAX_RULES, usedTokens } from './usedTokens.ts';
import { variantClassesSetting } from './variantSetting.ts';

const HTML_LIMIT = 600;

/**
 * `tokens: true` names the token each value comes from and describes what is like the element (`likeness`), which costs a walk of the page's rules and probes: only the
 * selection's snapshot, which the panel shows, asks (it also carries the root's font size, for the edits' `rem`). A describe, a pin or a picture's map of every element doesn't.
 */
export function snapshot(
  el: Element,
  id: string,
  overridden: StyleProp[],
  tokens = false,
  similar: (el: Element) => number = similarCount,
): ElementSnapshot {
  const cs = getComputedStyle(el);
  const styles = {} as Record<StyleProp, string>;
  for (const prop of STYLE_PROPS) styles[prop] = styleValue(cs, prop);
  const r = el.getBoundingClientRect();
  const used = tokens ? usedTokens(el) : {};
  const setBy = tokens ? classesSetting(el, NAME_PROPS, MAX_RULES) : {};
  const variantSet = tokens ? variantClassesSetting(el, STYLE_PROPS, MAX_RULES, true) : {};
  return {
    id,
    tag: el.tagName.toLowerCase(),
    selector: selectorFor(el),
    classes: classesOf(el),
    text: clip(normalize(el.textContent ?? ''), ELEMENT_TEXT_LIMIT),
    html: trimmedHtml(el),
    page: location.pathname + location.search + location.hash,
    ...writtenAt(el),
    styles,
    display: cs.display,
    rect: { x: r.x, y: r.y, width: r.width, height: r.height },
    ancestors: ancestorsOf(el).map(label).reverse(),
    overridden,
    ...(tokens && { rootFontSize: rootFontSize() }),
    similar: similar(el),
    ...(tokens && { likeness: describeLikeness(el) }),
    ...(inLayer(el) && { inLayer: true as const }),
    ...(Object.keys(used).length > 0 && { tokens: used }),
    ...(Object.keys(setBy).length > 0 && { setBy }),
    ...(Object.keys(variantSet).length > 0 && { variantSet }),
    ...paintOf(el, cs),
    ...(tokens && { ...sheetFacts(el), ...held(el) }),
  };
}

/** The place an element says it is written at, if it says one the canvas would take. */
function placeOn(el: Element): string | null {
  const place = el.getAttribute(SOURCE_ATTRIBUTE);
  return isSourcePlace(place) ? place : null;
}

/** How many elements of its document or shadow root one place in the source puts on the page. */
function countFrom(el: Element, source: string): number {
  const root = el.getRootNode() as Document | ShadowRoot;
  return Math.max(root.querySelectorAll(`[${SOURCE_ATTRIBUTE}="${CSS.escape(source)}"]`).length, 1);
}

/** Where an element is written, where the project's dev build says so: its own place, else that of what it's in. */
function writtenAt(el: Element): Pick<ElementSnapshot, 'source' | 'sourceWithin' | 'fromSource'> {
  const source = placeOn(el);
  if (source) return { source, fromSource: countFrom(el, source) };
  for (let p = parentOf(el); p; p = parentOf(p)) {
    const sourceWithin = placeOn(p);
    if (sourceWithin) return { sourceWithin };
  }
  return {};
}

/** The corners' tokens, the token the whole `font` comes from, the stylesheets that couldn't be read for token names, and the tokens of the part of the page it's in. */
function sheetFacts(el: Element): Pick<ElementSnapshot, 'cornerTokens' | 'fontToken' | 'unreadable' | 'partTokens'> {
  const cornerTokens = cornerTokensOf(el);
  const fontToken = fontTokenOf(el);
  const unreadable = unreadableHosts(el.ownerDocument);
  const partTokens = partsAround(el, resolveColor);
  return {
    ...(Object.keys(cornerTokens).length > 0 && { cornerTokens }),
    ...(fontToken && { fontToken }),
    ...(unreadable.length && { unreadable }),
    ...(partTokens.length && { partTokens }),
  };
}

/** What is in the element, for the slots of a component. */
function held(el: Element): Pick<ElementSnapshot, 'contents'> {
  const contents = contentsOf(el);
  return contents ? { contents } : {};
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A shape inside an `svg` has a fill and a stroke, which an HTML element's styles don't carry. */
function paintOf(el: Element, cs: CSSStyleDeclaration): { paint?: { fill: string; stroke: string } } {
  if (el.namespaceURI !== SVG_NS || el.tagName.toLowerCase() === 'svg') return {};
  return { paint: { fill: cs.getPropertyValue('fill'), stroke: cs.getPropertyValue('stroke') } };
}

/** What one `rem` is on this page, in px; none when the root's size can't be read. */
function rootFontSize(): number | undefined {
  const size = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  return size > 0 ? size : undefined;
}

/** Elements in the same document or shadow root with this tag and exactly these classes. */
function similarCount(el: Element): number {
  const root = el.getRootNode() as Document | ShadowRoot;
  const classes = stableClasses(el);
  let n = 0;
  for (const other of root.querySelectorAll(el.tagName)) if (stableClasses(other) === classes) n++;
  return Math.max(n, 1);
}

/** `similarCount` for many elements of one page at once: each tag of each root is looked through once. */
export function similarCounter(): (el: Element) => number {
  const counted = new Map<Node, Map<string, Map<string, number>>>();
  return (el) => {
    const root = el.getRootNode() as Document | ShadowRoot;
    const tags = counted.get(root) ?? new Map<string, Map<string, number>>();
    counted.set(root, tags);
    let classes = tags.get(el.tagName);
    if (!classes) {
      classes = new Map();
      for (const other of root.querySelectorAll(el.tagName)) {
        const key = stableClasses(other);
        classes.set(key, (classes.get(key) ?? 0) + 1);
      }
      tags.set(el.tagName, classes);
    }
    return Math.max(classes.get(stableClasses(el)) ?? 0, 1);
  };
}

/** `div.card.header`, used for the overlay tag and breadcrumb. */
export function label(el: Element): string {
  const cls = stableClassNames(classesOf(el)).slice(0, 2);
  // Read from the prototype: a form's field named `id` is what `form.id` gives (unshadowed.ts).
  const id = real(el, 'id');
  return real(el, 'tagName').toLowerCase() + (id ? `#${id}` : '') + cls.map((c) => `.${c}`).join('');
}

export function parentOf(el: Element): Element | null {
  const parent = real(el, 'parentElement');
  if (parent) return parent;
  const root = real(el, 'parentNode');
  return root instanceof ShadowRoot ? root.host : null;
}

function ancestorsOf(el: Element): Element[] {
  const out: Element[] = [];
  for (let p = parentOf(el); p && p !== document.documentElement; p = parentOf(p)) out.push(p);
  return out;
}

/** A property as the panel and verification read it. A shadow drops the layers that draw nothing (Tailwind's rings). */
export function styleValue(cs: CSSStyleDeclaration, prop: NameProp | Corner): string {
  if (prop === 'gap') return gapOf(cs);
  const value = cs.getPropertyValue(prop);
  return prop === 'box-shadow' ? visibleShadow(value) : value;
}

export function gapOf(cs: CSSStyleDeclaration): string {
  return cs.rowGap === cs.columnGap ? cs.rowGap : `${cs.rowGap} ${cs.columnGap}`;
}

function classesOf(el: Element): string {
  // SVG elements expose className as an SVGAnimatedString.
  return normalize(real(el, 'getAttribute')('class') ?? '');
}

/** The classes without the ones a framework toggles, as one string: what makes two elements the same kind. */
const stableClasses = (el: Element): string => stableClassNames(classesOf(el)).join(' ');

function normalize(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/** Find the element a `selectorFor()` selector names, descending through ` >>> ` shadow roots. */
export function resolveSelector(selector: string): Element | null {
  let root: ParentNode = document;
  let el: Element | null = null;
  for (const part of selector.split(' >>> ')) {
    try {
      el = root.querySelector(part);
    } catch {
      return null; // not a valid selector here
    }
    if (!el) return null;
    root = el.shadowRoot ?? el;
  }
  return el;
}

/** outerHTML with text clipped and children beyond the second level elided, and without the places `source` gives. */
function trimmedHtml(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll('*').forEach((c) => {
    if (depthWithin(c, clone) >= 2 && c.children.length) c.innerHTML = '…';
  });
  for (const c of clone.querySelectorAll('svg *')) c.remove();
  for (const c of [clone, ...clone.querySelectorAll(`[${SOURCE_ATTRIBUTE}]`)]) c.removeAttribute(SOURCE_ATTRIBUTE);
  const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    t.textContent = clip(normalize(t.textContent ?? ''), 80);
  }
  return clip(clone.outerHTML, HTML_LIMIT);
}

function depthWithin(node: Element, root: Element): number {
  let d = 0;
  for (let p = node.parentElement; p && p !== root; p = p.parentElement) d++;
  return d;
}
