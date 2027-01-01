// Whether a width query's rule (`@media (min-width: 900px)`) sets the element's radius, at this width or another: the
// radius then differs by width, and a change for all widths writes this screen's corners. Reading only, and only of
// the sheets that can be read, so nothing is claimed of one that can't.

import { CORNERS } from '../shared/corners.ts';
import { clip } from '../shared/text.ts';
import { type Standing, winnerOf } from './cascade.ts';
import { matchingStyles } from './matchingStyles.ts';

const SOURCES = [
  'border-radius',
  ...CORNERS,
  'border-start-start-radius',
  'border-start-end-radius',
  'border-end-start-radius',
  'border-end-end-radius',
];

const MEDIA_LIMIT = 80;

const important = (style: CSSStyleDeclaration): boolean =>
  SOURCES.some((s) => style.getPropertyPriority(s) === 'important');

const setsRadius = (style: CSSStyleDeclaration): boolean =>
  SOURCES.some((s) => style.getPropertyValue(s).trim() !== '');

/** The query of the first width rule that would set the radius over the rules under no query; none otherwise. */
export function radiusMedia(el: Element, maxRules: number): string | undefined {
  const rules = matchingStyles(el, maxRules, true)
    .filter((m) => setsRadius(m.style))
    .map((m, order) => ({ ...m, order, important: important(m.style) }));
  const plain = rules.filter((r) => !r.media);
  const found = rules.find((r) => /\bwidth\b/.test(r.media ?? '') && winnerOf<Standing>([...plain, r]) === r);
  return found?.media && clip(found.media, MEDIA_LIMIT);
}
