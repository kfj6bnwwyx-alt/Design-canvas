// Re-finding an element from what was recorded about it (docs/plan-comments.md
// "Anchors, not ids"): edits, mirrors, replays and verification all point at
// elements this way, since the page's own element ids last one page load.

import { type ElementKind, kindOf, sameKind } from '../shared/elementKind.ts';
import { isMasked } from '../shared/privacy.ts';
import { stableClassNames } from '../shared/stateClasses.ts';
import { clip } from '../shared/text.ts';
import { normalize, saidText } from './elementMarkup.ts';
import { resolveSelector } from './snapshot.ts';

/** What identifies an element across loads: its selector, plus its text and outerHTML when known. */
export interface AnchorRef {
  selector: string;
  /** Trimmed text, as snapshots record it (whitespace collapsed, clipped). */
  text?: string;
  /** Trimmed outerHTML: its opening tag gives the tag and classes. */
  html?: string;
  /** The page is another address of the param route it was recorded on, so it shows another record: see `resolveSibling`. */
  sibling?: true;
  /** For a sibling whose source has the edit: the classes the edit replaced there. */
  changed?: string[];
  /** The page has just gone to another address by itself, so an element known by id may have left it (previews.ts). */
  moved?: true;
}

/** `exact`: the selector still finds it. `moved`: found again by tag, classes or structure, confirmed by text. */
export type Resolved = { el: Element; how: 'exact' | 'moved' } | null;

const TEXT_LIMIT = 120;
/** An element's text as anchors record it: whitespace collapsed, clipped, what is marked private in it as blocks. */
export const textOf = (el: Element) => clip(normalize(saidText(el)), TEXT_LIMIT);
export { normalize as normalizeText };

/** Whether it says `want`, as it is recorded now or, for what was recorded before its page marked it, as it stands. */
const says = (el: Element, want: string): boolean =>
  textOf(el) === want || clip(normalize(el.textContent ?? ''), TEXT_LIMIT) === want;

/**
 * Find an element again, in order: the selector, if its text still matches;
 * then the same structure without classes with that text (its classes changed,
 * e.g. an applied edit; positions such as :nth-of-type still pin it down); then
 * the same tag and classes with that text (it moved). A fallback only counts
 * when exactly one element fits: two rows of "Edit" buttons, or a wrapper with
 * the same text as its child, are ambiguous, and a wrong match would be worse
 * than none. Without text to confirm a match, only the exact selector counts.
 * Null means detached: the element changed beyond recognition or is gone.
 */
export function resolveAnchor(a: AnchorRef): Resolved {
  if (a.sibling) return resolveSibling(a);
  const want = normalize(a.text ?? '');
  const ok = (el: Element) => !want || says(el, want);
  const exact = resolveSelector(a.selector);
  if (exact && ok(exact)) return { el: exact, how: 'exact' };
  // Blocks say only how long a private text is: enough to doubt an element by, never to pick one.
  if (!want || isMasked(want)) return null;

  const root = rootFor(a.selector);
  if (!root) return null;
  const only = (els: Element[]) => {
    const fits = els.filter(ok);
    return fits.length === 1 ? fits[0] : null;
  };

  const byStructure = only(sameStructure(root, a.selector));
  if (byStructure) return { el: byStructure, how: 'moved' };

  const tag = /^<([\w-]+)/.exec(a.html ?? '')?.[1];
  const classes = normalize(/^<[^>]*\sclass="([^"]*)"/.exec(a.html ?? '')?.[1] ?? '');
  if (tag) {
    const sameKind = Array.from(root.querySelectorAll(tag)).filter(
      (el) => normalize(el.getAttribute('class') ?? '') === classes,
    );
    const byTag = only(sameKind);
    if (byTag) return { el: byTag, how: 'moved' };
  }
  return null;
}

/**
 * The element an anchor is of, only where there is no doubt: its selector still finds it, with its text, or with none to
 * tell by, as the recorded kind. What a fallback finds may be another one, so it isn't it.
 */
export function certainElement(a: AnchorRef): Element | null {
  const found = resolveAnchor(a);
  if (found?.how !== 'exact') return null;
  if (normalize(a.text ?? '')) return found.el;
  const kind = kindOf(a.html);
  return kind && sameKind(kind, kindIn(found.el)) ? found.el : null;
}

/** What the selector's last part finds once its classes are taken out; nothing if that leaves no valid selector. */
function sameStructure(root: ParentNode, selector: string): Element[] {
  const last = selector.split(' >>> ').pop() ?? '';
  const loose = last.replace(/\.(-?[A-Za-z_][\w-]*|\\.)+/g, '').replace(/\s+/g, ' ');
  try {
    return Array.from(root.querySelectorAll(loose));
  } catch {
    return [];
  }
}

const kindIn = (el: Element): ElementKind => ({
  tag: el.tagName.toLowerCase(),
  classes: stableClassNames(el.getAttribute('class') ?? ''),
});

/**
 * The element on another address of the same param route. It shows another record, so its text says nothing: the
 * selector finds it, and it has to be of the recorded kind (its tag and classes). Where the source has the edit, its
 * classes changed, which the selector may hold: then the same structure without them, still of that kind but for what
 * was replaced. Otherwise only a label that reads the same in every record is found again, where exactly one of that
 * kind does. Never by structure alone: with neither classes nor text to confirm it, it would be a guess.
 */
function resolveSibling(a: AnchorRef): Resolved {
  const kind = kindOf(a.html);
  if (!kind) return null;
  const fits = (el: Element) => sameKind(kind, kindIn(el), a.changed);
  const exact = resolveSelector(a.selector);
  if (exact && fits(exact)) return { el: exact, how: 'exact' };
  const root = rootFor(a.selector);
  if (!root) return null;
  const alone = (els: Element[]) => (els.length === 1 ? { el: els[0], how: 'moved' as const } : null);
  const changed = a.changed?.length ? alone(sameStructure(root, a.selector).filter(fits)) : null;
  const want = normalize(a.text ?? '');
  if (changed || !want) return changed;
  return alone(Array.from(root.querySelectorAll(kind.tag)).filter((el) => fits(el) && says(el, want)));
}

/** The document, or for a selector through shadow roots (` >>> `) the innermost root. */
export function rootFor(selector: string): ParentNode | null {
  const parts = selector.split(' >>> ');
  parts.pop();
  if (!parts.length) return document;
  const host = resolveSelector(parts.join(' >>> '));
  return host?.shadowRoot ?? host;
}
