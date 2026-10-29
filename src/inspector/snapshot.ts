import { type ElementSnapshot, STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';

const TEXT_LIMIT = 120;
const HTML_LIMIT = 600;

export function snapshot(el: Element, id: string, overridden: StyleProp[]): ElementSnapshot {
  const cs = getComputedStyle(el);
  const styles = {} as Record<StyleProp, string>;
  for (const prop of STYLE_PROPS) styles[prop] = prop === 'gap' ? gapOf(cs) : cs.getPropertyValue(prop);
  const r = el.getBoundingClientRect();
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
    similar: similarCount(el),
  };
}

/** Elements in the same document or shadow root with this tag and exactly these classes. */
function similarCount(el: Element): number {
  const root = el.getRootNode() as Document | ShadowRoot;
  const classes = classesOf(el);
  let n = 0;
  for (const other of root.querySelectorAll(el.tagName)) if (classesOf(other) === classes) n++;
  return Math.max(n, 1);
}

/** `div.card.header`, used for the overlay tag and breadcrumb. */
export function label(el: Element): string {
  const cls = classesOf(el).split(' ').filter(Boolean).slice(0, 2);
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

function normalize(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function clip(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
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

/**
 * Find an element again after its classes may have changed (an edit applied to
 * source): the exact selector first, then the same structure with the classes
 * dropped (keeping tags, ids and :nth-of-type), picking the one whose text
 * matches. Null when nothing matches both.
 */
export function resolveLoosely(selector: string, text: string): Element | null {
  const exact = resolveSelector(selector);
  const want = normalize(text);
  const textOk = (el: Element) => !want || clip(normalize(el.textContent ?? ''), TEXT_LIMIT) === want;
  if (exact && textOk(exact)) return exact;
  // Without text to confirm it, a class-free selector (`div > div`) could land on any element.
  if (!want) return null;
  // Shadow boundaries: only the last part's classes are relaxed.
  const parts = selector.split(' >>> ');
  const last = parts.pop() ?? '';
  const host = parts.length ? resolveSelector(parts.join(' >>> ')) : null;
  const root: ParentNode | null = parts.length ? (host?.shadowRoot ?? host) : document;
  if (!root) return null;
  const loose = last.replace(/\.(-?[A-Za-z_][\w-]*|\\.)+/g, '').replace(/\s+/g, ' ');
  try {
    return Array.from(root.querySelectorAll(loose)).find(textOk) ?? null;
  } catch {
    return null;
  }
}

function segment(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const cls = classesOf(el)
    .split(' ')
    .filter((c) => c && /^[A-Za-z_-][\w-]*$/.test(c))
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
