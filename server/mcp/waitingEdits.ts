// `screenshot_page` pictures the page with the edits the person sees waiting in the canvas: which those are, as a
// stylesheet the picture wears (the one `canvas publish --unsent-edits` writes, unsentCss.ts), and what the answer says
// about it. Waiting is not sent, or sent and not verified. A version not chosen is never worn, and a variant's edits
// only once sent. A token's edit isn't put on a picture. Plain functions.

import type { Edit } from '../../src/shared/edit.ts';
import { sendState } from '../../src/shell/editSending.ts';
import { isTokenTracked, onPage, type TrackedEdit } from '../../src/shell/edits.ts';
import { styleOf } from '../publish/unsentCss.ts';
import type { ShadowStyle } from '../screenshot.ts';

export interface Dress {
  css: string;
  shadow: ShadowStyle[];
  /** The selectors of the edits worn, to tell which the page had no shown element for. */
  find: string[];
  /** Edits worn that Claude hasn't been sent, or not as they are now. */
  unsent: number;
  /** Edits worn that are sent and not verified. */
  sent: number;
  /** Edits of which some change has no safe rule. */
  leftOut: number;
  /** Token edits waiting, which no picture wears. */
  tokens: number;
}

type SentOf = (id: string) => Edit | undefined;

const waiting = (t: TrackedEdit, sent: SentOf): boolean => {
  if (t.notChosen || sendState(t, sent(t.edit.id)) === 'verified') return false;
  // A variant keeps its edits to itself until its version is sent.
  return t.group === '' || sent(t.edit.id) !== undefined;
};

/** What a picture of `page` wears. */
export function dressFor(tracked: TrackedEdit[], sent: SentOf, page: string): Dress {
  const mine = tracked.filter((t) => !isTokenTracked(t) && onPage(t, page) && waiting(t, sent));
  const styles = mine.map((t) => ({ t, style: styleOf([t]) }));
  const worn = styles.filter(({ style }) => style.changes + style.shadowChanges > 0).map(({ t }) => t);
  const all = styleOf(worn);
  const state = worn.map((t) => sendState(t, sent(t.edit.id)));
  const unsent = state.filter((s) => s === 'unsent' || s === 'changed').length;
  return {
    css: all.css,
    shadow: all.shadow,
    find: worn.map((t) => t.edit.element?.selector ?? ''),
    unsent,
    sent: worn.length - unsent,
    leftOut: styles.filter(({ t, style }) => style.changes + style.shadowChanges < t.edit.changes.length).length,
    tokens: tracked.filter((t) => isTokenTracked(t) && !t.notChosen && sendState(t, sent(t.edit.id)) !== 'verified')
      .length,
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What couldn't be put on a picture that wears the rest. */
function missingParts(dress: Dress, notFound: number): string[] {
  const parts: string[] = [];
  if (notFound)
    parts.push(`${notFound} of them ${notFound === 1 ? 'was' : 'were'} on an element not found or not shown here`);
  if (dress.leftOut) parts.push(`${dress.leftOut} had a change that couldn’t be written as CSS and is left out`);
  if (dress.tokens) parts.push(`${plural(dress.tokens, 'design token edit')} waiting aren’t in the picture`);
  return parts;
}

/** The line the answer has about the waiting edits, or null when there are none. */
export function wearNote(dress: Dress, wear: boolean, notFound: number): string | null {
  const count = dress.find.length;
  if (!count && !dress.tokens && !dress.leftOut) return null;
  const edits = plural(count, 'edit');
  if (!wear)
    return `${edits} waiting in the canvas ${count === 1 ? 'is' : 'are'} not in this picture: it is the page as served. Leave out edits: false to see them.`;
  const head = count
    ? `This picture wears ${edits} waiting in the canvas (${dress.unsent} not sent to you, ${dress.sent} sent and not yet verified), as the person sees them. So it can't show whether the source has them: to check your own change, call again with edits: false.`
    : 'Edits are waiting in the canvas that this picture doesn’t wear.';
  const rest = missingParts(dress, notFound);
  return rest.length ? `${head} ${rest.join('; ')}.` : head;
}
