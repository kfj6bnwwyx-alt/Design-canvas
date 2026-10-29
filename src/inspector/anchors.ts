// Re-finding an element from what was recorded about it (docs/plan-comments.md
// "Anchors, not ids"): edits, mirrors, replays and verification all point at
// elements this way, since the page's own element ids last one page load.

import { resolveSelector } from './snapshot.ts';

/** What identifies an element across loads: its selector, plus its text and outerHTML when known. */
export interface AnchorRef {
  selector: string;
  /** Trimmed text, as snapshots record it (whitespace collapsed, clipped). */
  text?: string;
  /** Trimmed outerHTML: its opening tag gives the tag and classes. */
  html?: string;
}

/** `exact`: the selector still finds it. `moved`: found again by tag, classes or structure, confirmed by text. */
export type Resolved = { el: Element; how: 'exact' | 'moved' } | null;

const TEXT_LIMIT = 120;
const normalize = (s: string) => s.replace(/\s+/g, ' ').trim();
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** An element's text as anchors record it: whitespace collapsed, clipped. */
export const textOf = (el: Element) => clip(normalize(el.textContent ?? ''), TEXT_LIMIT);
export { normalize as normalizeText };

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
  const want = normalize(a.text ?? '');
  const ok = (el: Element) => !want || textOf(el) === want;
  const exact = resolveSelector(a.selector);
  if (exact && ok(exact)) return { el: exact, how: 'exact' };
  if (!want) return null;

  const root = rootFor(a.selector);
  if (!root) return null;
  const only = (els: Element[]) => {
    const fits = els.filter(ok);
    return fits.length === 1 ? fits[0] : null;
  };

  const last = a.selector.split(' >>> ').pop() ?? '';
  const loose = last.replace(/\.(-?[A-Za-z_][\w-]*|\\.)+/g, '').replace(/\s+/g, ' ');
  try {
    const byStructure = only(Array.from(root.querySelectorAll(loose)));
    if (byStructure) return { el: byStructure, how: 'moved' };
  } catch {
    // not a valid selector once classes are gone: try the next way
  }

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

/** The document, or for a selector through shadow roots (` >>> `) the innermost root. */
function rootFor(selector: string): ParentNode | null {
  const parts = selector.split(' >>> ');
  parts.pop();
  if (!parts.length) return document;
  const host = resolveSelector(parts.join(' >>> '));
  return host?.shadowRoot ?? host;
}
