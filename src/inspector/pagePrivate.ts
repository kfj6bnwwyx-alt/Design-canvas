// What a page marks private is left out of its last-seen snapshot (SPEC.md, "Last-seen snapshots"): an element with
// `data-canvas-private`, and the marks session recorders already use, is written with its text replaced by blocks of the
// same length, the text in its attributes the same, and its pictures and backgrounds left out, its size kept. All that is
// under it, in its open shadow roots too. Pictures and backgrounds are never fetched for it either (pageImages.ts,
// pageBackgrounds.ts), so nothing of it is in the snapshot or asked for. Nor is an address of it: no link, svg picture
// or url in its inline style (an address can say who or what).

import { mapCssUrls, RawCss } from './cssUrls.ts';

/** The marks, as selectors: the canvas's own, then those of session recorders (PostHog, FullStory, Hotjar, Sentry, rrweb, LogRocket's `data-private`). */
export const PRIVATE_MARKS = [
  '[data-canvas-private]',
  '[data-private]',
  '[data-sl="mask"]',
  '.ph-no-capture',
  '.fs-mask',
  '.fs-exclude',
  '[data-hj-suppress]',
  '.sentry-mask',
  '.sentry-block',
  '[data-rrweb-ignore]',
  '.rr-block',
] as const;

const SELECTOR = PRIVATE_MARKS.join(',');

/** The attribute a masked element is given, which the snapshot's own rule for backgrounds goes by. */
export const MASKED = 'data-canvas-masked';

/** The rule that leaves backgrounds out of what is masked, in the tree it's written in. */
export const MASKED_RULE =
  `<style data-canvas-masked-style>[${MASKED}],[${MASKED}] *,[${MASKED}]::before,[${MASKED}]::after,` +
  `[${MASKED}] *::before,[${MASKED}] *::after{background-image:none!important}</style>`;

/** Whether an element carries one of the marks itself. */
export function markedPrivate(el: Element): boolean {
  try {
    return el.matches(SELECTOR);
  } catch {
    return false;
  }
}

/** Whether an element, or one of those it is in (through the shadow roots it is in too), carries a mark. */
export function underPrivate(el: Element): boolean {
  for (let at: Element | null = el; at; ) {
    if (markedPrivate(at)) return true;
    const root = at.getRootNode();
    at = at.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
  }
  return false;
}

const BLOCK = '█';

/** The text with each character but a space as a block: the same length, so the layout is about the same. */
export const maskText = (text: string): string => text.replace(/\S/g, BLOCK);

/** Attributes that say something in words, for a screen reader or a tooltip. */
const WORDS = new Set([
  'title',
  'alt',
  'aria-label',
  'aria-description',
  'aria-placeholder',
  'aria-valuetext',
  'placeholder',
  'value',
]);

export const wordsAttribute = (name: string): boolean => WORDS.has(name.toLowerCase());

/** Attributes that name a picture or other thing to load. */
const LOADED = new Set(['src', 'srcset', 'sizes', 'poster', 'data', 'background', 'loading', 'srcdoc']);

/** Attributes that hold an address, which can say who or what a thing is: a link, an svg picture or `<use>` of another file. */
const ADDRESSES = new Set(['href', 'xlink:href', 'action', 'formaction', 'cite', 'ping', 'longdesc', 'manifest']);

/** An address under a mark, kept only when it points inside the page itself (`#local`). */
export const addressAttribute = (name: string, value: string): boolean =>
  ADDRESSES.has(name.toLowerCase()) && !value.trim().startsWith('#');

/** A style with each `url()` as `none`, so nothing is asked for and no address is left (a `mask-image`, a `content`). */
export const withoutStyleUrls = (style: string): string => mapCssUrls(style, () => new RawCss('none'));

export const loadedAttribute = (name: string): boolean => LOADED.has(name.toLowerCase());
