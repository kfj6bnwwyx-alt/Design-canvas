// `screenshot_page` pictures the page with the edits the person sees waiting in the canvas: which those are, as a
// stylesheet the picture wears (the one `canvas publish --unsent-edits` writes, unsentCss.ts), and what the answer says
// about it. Waiting is not sent, or sent and not verified. A version not chosen is never worn, and a variant's edits
// only once sent. A token's edit belongs to the board, so every page's picture wears it. Plain functions.

import { type EditPages, NO_ROUTES } from '../../src/model/editPages.ts';
import { sendState } from '../../src/model/editSending.ts';
import { isTokenTracked, onPage, type TrackedEdit } from '../../src/model/edits.ts';
import type { Edit } from '../../src/shared/edit.ts';
import { kindOf } from '../../src/shared/elementKind.ts';
import { styleOf } from '../publish/unsentCss.ts';
import type { ShadowStyle, TokenValue } from '../screenshot.ts';
import { borrowedTokens } from '../unusedTokens.ts';

export interface Dress {
  /** The element edits' rules; the token values are apart, to be worn by the canvas's preview. */
  css: string;
  shadow: ShadowStyle[];
  tokens: TokenValue[];
  /** The selectors of the element edits worn, to tell which the page had no shown element for. */
  find: string[];
  /** Edits worn that Claude hasn't been sent, or not as they are now. */
  unsent: number;
  /** Edits worn that are sent and not verified. */
  sent: number;
  /** Edits of which some change has no safe rule. */
  leftOut: number;
  /** Edits worn that go to every instance of a component: the picture has them on the one element. */
  everywhere: number;
}

type SentOf = (id: string) => Edit | undefined;

const waiting = (t: TrackedEdit, sent: SentOf): boolean => {
  if (t.notChosen || sendState(t, sent(t.edit.id)) === 'verified') return false;
  // A variant keeps its edits to itself until its version is sent.
  return t.group === '' || sent(t.edit.id) !== undefined;
};

/** A class as an attribute selector says it: a class may hold what a `.class` would need escaped. */
const withClass = (name: string) => `[class~="${name.replace(/["\\\\]/g, '\\\\$&')}"]`;

/**
 * An edit made on another address of the page's route, to be worn there: its rule only takes an element of the same kind
 * (tag and classes), as the canvas finds it, since a record's own rows may put another in its place. Null where its kind
 * isn't known. `:where` adds no weight, so it never beats the page's own edit of the element.
 */
function onAnotherRecord(t: TrackedEdit): TrackedEdit | null {
  const element = t.edit.element;
  const kind = kindOf(element?.html);
  if (!element || !kind) return null;
  const selector = `${element.selector}:where(${kind.tag}${kind.classes.map(withClass).join('')})`;
  return { ...t, edit: { ...t.edit, element: { ...element, selector } } as Edit };
}

/** The edits that show on `page`: every token's, its own, and before those the ones made on its route's other addresses. */
function shownOn(tracked: TrackedEdit[], page: string, pages: EditPages): TrackedEdit[] {
  const siblings = tracked.filter((t) => t.edit.element && pages.isSibling(t.edit.element.page, page));
  return [
    ...siblings.flatMap((t) => onAnotherRecord(t) ?? []),
    ...tracked.filter((t) => isTokenTracked(t) || onPage(t, page)),
  ];
}

/** What a picture of `page` wears. */
export function dressFor(tracked: TrackedEdit[], sent: SentOf, page: string, pages: EditPages = NO_ROUTES): Dress {
  // Asked of the edits as they are: one with its selector narrowed for another record reads as changed since it was sent.
  const mine = shownOn(
    tracked.filter((t) => waiting(t, sent)),
    page,
    pages,
  );
  const styles = mine.map((t) => ({ t, style: styleOf([t]) }));
  const worn = styles.filter(({ style }) => style.changes + style.shadowChanges > 0).map(({ t }) => t);
  // Verified with no page using it, a build may have left a new token out, so the picture brings it where it is used.
  const borrowed = borrowedTokens(tracked, sent, worn);
  const all = styleOf([...borrowed, ...worn]);
  const state = worn.map((t) => sendState(t, sent(t.edit.id)));
  const unsent = state.filter((s) => s === 'unsent' || s === 'changed').length;
  return {
    css: all.elementCss,
    tokens: all.tokenValues,
    shadow: all.shadow,
    find: worn.flatMap((t) => (t.edit.element ? [t.edit.element.selector] : [])),
    unsent,
    everywhere: worn.filter((t) => t.edit.componentReach?.reach === 'every').length,
    sent: worn.length - unsent,
    leftOut: styles.filter(({ t, style }) => style.changes + style.shadowChanges < t.edit.changes.length).length,
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What couldn't be put on a picture that wears the rest. */
function missingParts(dress: Dress, notFound: number): string[] {
  const parts: string[] = [];
  if (notFound)
    parts.push(`${notFound} of them ${notFound === 1 ? 'was' : 'were'} on an element not found or not shown here`);
  if (dress.everywhere)
    parts.push(
      `${dress.everywhere} ${dress.everywhere === 1 ? 'goes' : 'go'} to every instance of a component and ${dress.everywhere === 1 ? 'shows' : 'show'} only on the element ${dress.everywhere === 1 ? 'it was' : 'each was'} made on, where the board shows every one`,
    );
  if (dress.leftOut) parts.push(`${dress.leftOut} had a change that couldn’t be written as CSS and is left out`);
  return parts;
}

/** The line the answer has about the waiting edits, or null when there are none. */
export function wearNote(dress: Dress, wear: boolean, notFound: number): string | null {
  const count = dress.unsent + dress.sent;
  if (!count && !dress.leftOut) return null;
  const edits = plural(count, 'edit');
  if (!wear)
    return `${edits} waiting in the canvas ${count === 1 ? 'is' : 'are'} not in this picture: it is the page as served. Leave out edits: false to see them.`;
  const head = count
    ? `This picture wears ${edits} waiting in the canvas (${dress.unsent} not sent to you, ${dress.sent} sent and not yet verified). So it can't show whether the source has them: to check your own change, call again with edits: false.`
    : 'Edits are waiting in the canvas that this picture doesn’t wear.';
  const rest = missingParts(dress, notFound);
  return rest.length ? `${head} ${rest.join('; ')}.` : head;
}
