// How far a change to a component goes, as an element edit carries it (`Edit.componentReach`): to the component, so
// everywhere it is used, or only to the place the selected one is used. Not the `component` an edit's context gives
// Claude, which the server works out afresh from the source. A saved file's or a request's word is untrusted. Pure.

import { MAX_COMPONENT_NAME } from './components.ts';
import type { ComponentReach, Edit } from './edit.ts';
import { isObject } from './guards.ts';
import { isSourcePlace, parseSourcePlace } from './sourcePlace.ts';
import { isProjectPath } from './tokens.ts';

/** A name or file as text: nothing that could be a second line or turn the writing round. */
const ODD = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>"`]/u;

const isText = (v: unknown, most: number): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= most && !ODD.test(v);

export function isComponentReach(v: unknown): v is ComponentReach {
  if (!isObject(v)) return false;
  const { name, file, line, end, reach, usedIn, inList } = v;
  return (
    isText(name, MAX_COMPONENT_NAME) &&
    isText(file, 320) &&
    isProjectPath(file) &&
    Number.isSafeInteger(line) &&
    (line as number) > 0 &&
    (end === undefined || (Number.isSafeInteger(end) && (end as number) >= (line as number))) &&
    (reach === 'every' || reach === 'one') &&
    (usedIn === undefined || isSourcePlace(usedIn)) &&
    (inList === undefined || inList === true)
  );
}

/** The edit, less a `componentReach` that isn't well-formed: the change itself stands without it. */
export function withCleanReach<E extends Edit>(edit: E): E {
  const { componentReach } = edit as { componentReach?: unknown };
  if (componentReach === undefined) return edit;
  if (edit.element !== undefined && isComponentReach(componentReach)) return edit;
  const { componentReach: _, ...rest } = edit as E & { componentReach?: unknown };
  return rest as E;
}

/**
 * The source place that every instance of the edit's component has this element written at, or null: only where the
 * page's mark puts the element in the component's own file.
 */
export function reachPlace(edit: Edit): string | null {
  const { componentReach, element } = edit;
  if (!componentReach || !element?.source) return null;
  return parseSourcePlace(element.source)?.file === componentReach.file ? element.source : null;
}

/** At most this many instances of a component on a page are styled by a preview: the outlines' own cap (similar.ts). */
export const MOST_PREVIEWED = 500;
