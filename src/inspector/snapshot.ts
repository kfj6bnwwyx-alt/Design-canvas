import { NAME_PROPS } from '../shared/elementMap.ts';
import { type ElementSnapshot, STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';
import { clip } from '../shared/text.ts';
import { classesSetting } from './setByClass.ts';
import { describeLikeness } from './similarMarks.ts';
import { stableClassNames } from './stateClasses.ts';
import { fontTokenOf, MAX_RULES, usedTokens } from './usedTokens.ts';
import { variantClassesSetting } from './variantSetting.ts';

const TEXT_LIMIT = 120;
const HTML_LIMIT = 600;

/**
 * `tokens: true` names the token each value comes from and describes what is like the element (`likeness`), which costs a walk of the page's rules and probes: only the
 * selection's snapshot, which the panel shows, asks (it also carries the root's font size, for the edits' `rem`). A describe, a pin or a picture's map of every element doesn't.
 */
export function snapshot(el: Element, id: string, overridden: StyleProp[], tokens = false): ElementSnapshot {
  const cs = getComputedStyle(el);
  const styles = {} as Record<StyleProp, string>;
  for (const prop of STYLE_PROPS) styles[prop] = prop === 'gap' ? gapOf(cs) : cs.getPropertyValue(prop);
  const r = el.getBoundingClientRect();
  const used = tokens ? usedTokens(el) : {};
  const setBy = tokens ? classesSetting(el, NAME_PROPS, MAX_RULES) : {};
  const variantSet = tokens ? variantClassesSetting(el, STYLE_PROPS, MAX_RULES, true) : {};
  const fontToken = tokens ? fontTokenOf(el) : undefined;
  return {
    id,
    tag: el.tagName.toLowerCase(),
    selector: selectorFor(el),
    classes: classesOf(el),
    text: clip(normalize(el.textContent ?? ''), TEXT_LIMIT),
    html: trimmedHtml(el),
    page: location.pathname + location.search + location.hash,
    styles,
    display: cs.display,
    rect: { x: r.x, y: r.y, width: r.width, height: r.height },
    ancestors: ancestorsOf(el).map(label).reverse(),
    overridden,
    ...(tokens && { rootFontSize: rootFontSize() }),
    similar: similarCount(el),
    ...(tokens && { likeness: describeLikeness(el) }),
    ...(Object.keys(used).length > 0 && { tokens: used }),
    ...(Object.keys(setBy).length > 0 && { setBy }),
    ...(Object.keys(variantSet).length > 0 && { variantSet }),
    ...paintOf(el, cs),
    ...(fontToken && { fontToken }),
  };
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

/** `div.card.header`, used for the overlay tag and breadcrumb. */
export function label(el: Element): string {
  const cls = stableClassNames(classesOf(el)).slice(0, 2);
  return el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + cls.map((c) => `.${c}`).join('');
}

export function parentOf(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.parentNode;
  return root instanceof ShadowRoot ? root.host : null;
}

function ancestorsOf(el: Element): Element[] {
  const out: Element[] = [];
  for (let p = parentOf(el); p && p !== document.documentElement; p = parentOf(p)) out.push(p);
  return out;
}

export function gapOf(cs: CSSStyleDeclaration): string {
  return cs.rowGap === cs.columnGap ? cs.rowGap : `${cs.rowGap} ${cs.columnGap}`;
}

function classesOf(el: Element): string {
  // SVG elements expose className as an SVGAnimatedString.
  return normalize(el.getAttribute('class') ?? '');
}

/** The classes without the ones a framework toggles, as one string: what makes two elements the same kind. */
const stableClasses = (el: Element): string => stableClassNames(classesOf(el)).join(' ');

function normalize(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * A selector precise enough for the LLM to grep for: ids win, otherwise
 * tag + classes with :nth-of-type where siblings are ambiguous, up to four
 * levels. Shadow-root boundaries are joined with ` >>> `.
 */
function selectorFor(el: Element): string {
  const parts: string[] = [];
  let node: Element | null = el;
  let depth = 0;
  while (node && node !== document.documentElement && depth < 4) {
    if (node.id && /^[A-Za-z][\w-]*$/.test(node.id)) {
      parts.unshift(`#${node.id}`);
      break;
    }
    parts.unshift(segment(node));
    depth++;
    const root = node.parentNode;
    if (root instanceof ShadowRoot) {
      parts.unshift(`${selectorFor(root.host)} >>>`);
      break;
    }
    node = node.parentElement;
  }
  return parts.join(' > ').replace(/ >>> > /g, ' >>> ');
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

function segment(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const cls = stableClassNames(classesOf(el))
    .filter((c) => /^[A-Za-z_-][\w-]*$/.test(c))
    .slice(0, 3);
  let seg = tag + cls.map((c) => `.${c}`).join('');
  const parent = el.parentElement;
  if (parent) {
    const same = Array.from(parent.children).filter((s) => s.tagName === el.tagName);
    if (same.length > 1) seg += `:nth-of-type(${same.indexOf(el) + 1})`;
  }
  return seg;
}

/** outerHTML with text clipped and children beyond the second level elided. */
function trimmedHtml(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll('*').forEach((c) => {
    if (depthWithin(c, clone) >= 2 && c.children.length) c.innerHTML = '…';
  });
  for (const c of clone.querySelectorAll('svg *')) c.remove();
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
