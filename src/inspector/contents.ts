// What is in the selected element that was written elsewhere, by source places: what its slots are told from.

import { type Contents, MAX_HELD } from '../shared/components.ts';
import { parseSourcePlace, SOURCE_ATTRIBUTE } from '../shared/sourcePlace.ts';

/** The most elements looked at. */
const MAX_WALKED = 500;

const placeOf = (el: Element) => parseSourcePlace(el.getAttribute(SOURCE_ATTRIBUTE));

/** Where the nearest element around one that says is written. */
export function around(el: Element): string | null {
  for (let up = el.parentElement; up; up = up.parentElement) {
    if (placeOf(up)) return up.getAttribute(SOURCE_ATTRIBUTE);
  }
  return null;
}

const hasOwnText = (el: Element): boolean =>
  [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && !!n.nodeValue?.trim());

export function contentsOf(el: Element): Contents | null {
  const own = placeOf(el);
  if (!own) return null;
  const held: Contents['held'] = [];
  let more = false;
  let walked = 0;
  const look = (parent: Element) => {
    const before = held.length;
    for (const child of parent.children) {
      if (more || ++walked > MAX_WALKED || held.length >= MAX_HELD) {
        more = true;
        return;
      }
      const place = placeOf(child);
      if (!place || place.file === own.file) look(child);
      else {
        const text = child.childElementCount === 0 && !!child.textContent?.trim();
        held.push({ source: child.getAttribute(SOURCE_ATTRIBUTE) as string, text });
      }
    }
    // Words beside them say nothing of who wrote them: the component, or the place that uses it.
    if (held.length > before && hasOwnText(parent)) more = true;
  };
  look(el);
  return {
    at: el.getAttribute(SOURCE_ATTRIBUTE) as string,
    around: around(el),
    held,
    ...(more ? { more: true as const } : {}),
    bare: el.childElementCount === 0 && !el.textContent?.trim(),
  };
}
