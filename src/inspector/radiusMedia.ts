// Whether a width query's rule (`@media (min-width: 900px)`) sets the element's radius, at this width or another: the
// radius then differs by width, and a change for all widths writes this screen's corners. Reading only, and only of
// the sheets that can be read, so nothing is claimed of one that can't.

import { clip } from '../shared/text.ts';
import { type Standing, winnerOf } from './cascade.ts';
import { hostSheets, matchingStyles, sheetsFor, slotSheets } from './matchingStyles.ts';
import { KEEP_MS, sheetKey } from './usedTokens.ts';

const MEDIA_LIMIT = 80;

const ofWidth = (media: string | undefined): boolean => !!media && /\bwidth\b/.test(media);

/** Whether a block declares a corner's radius: a shorthand is listed as its corners, whatever is in it. */
function setsRadius(style: CSSStyleDeclaration): boolean {
  for (let i = 0; i < style.length; i++) if (style[i]?.endsWith('-radius')) return true;
  return false;
}

const important = (style: CSSStyleDeclaration): boolean =>
  Array.from(style).some((name) => name.endsWith('-radius') && style.getPropertyPriority(name) === 'important');

const seen = new WeakMap<Node, { at: number; stamp: string; any: boolean }>();

/**
 * Whether any rule under a width query sets a radius, on whatever element: declarations only, no selector matched, and
 * kept while the sheets stay as they were, so that a page with none pays next to nothing at each measure.
 */
function anyByWidth(el: Element, maxRules: number): boolean {
  const stamp = [...sheetsFor(el), ...hostSheets(el), ...slotSheets(el)].map(sheetKey).join(',');
  const root = el.getRootNode();
  const known = seen.get(root);
  const at = performance.now();
  if (known && known.stamp === stamp && at - known.at < KEEP_MS) return known.any;
  let any = false;
  matchingStyles(el, maxRules, {
    everyMedia: true,
    wanted: (style, media) => {
      any ||= ofWidth(media) && setsRadius(style);
      return false;
    },
  });
  seen.set(root, { at, stamp, any });
  return any;
}

/** The query of the first width rule that would set the radius over the rules under no query; none otherwise. */
export function radiusMedia(el: Element, maxRules: number): string | undefined {
  if (!anyByWidth(el, maxRules)) return undefined;
  const rules = matchingStyles(el, maxRules, { everyMedia: true, wanted: setsRadius }).map((m, order) => ({
    ...m,
    order,
    important: important(m.style),
  }));
  const plain = rules.filter((r) => !r.media);
  const found = rules.find((r) => ofWidth(r.media) && winnerOf<Standing>([...plain, r]) === r);
  return found?.media && clip(found.media, MEDIA_LIMIT);
}
