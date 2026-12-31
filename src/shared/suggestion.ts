// Edits Claude suggests for a comment thread through the MCP tool suggest_edits
// (docs/plan-comments.md phase C): the server forwards them to the open canvas,
// which previews them as unsent edits on the thread's element.

import { isObject } from './guards.ts';
import { STYLE_PROPS, type StyleProp } from './protocol.ts';

interface SuggestedChange {
  prop: StyleProp;
  /** A CSS value: `16px`, `600`. */
  value: string;
  /** Limit the change to one device's range: `Mobile`, `Tablet`, `Laptop` or `Desktop`. */
  breakpoint?: string;
}

/**
 * Why a suggestion can't be shown. Neither says the page or the selector: an issue's author may have written them, and
 * the canvas never repeats that in its own voice.
 */
export const THREAD_PAGE_NOT_SHOWN =
  "No screen shows the thread's page. Ask the user to open it in the canvas if they want to see the change there.";
export const THREAD_ELEMENT_GONE = "The thread's element isn't on its page any more.";

export interface Suggestion {
  /** The thread it answers. */
  thread: string;
  /** The thread's element, as its anchor has it. */
  page: string;
  selector: string;
  text: string;
  html: string;
  changes: SuggestedChange[];
}

export const MAX_SUGGESTED_CHANGES = 20;

/** A suggestion from untrusted JSON (the event payload), or null. */
export function parseSuggestion(data: unknown): Suggestion | null {
  if (!isObject(data)) return null;
  const { thread, page, selector, text, html, changes } = data;
  if (
    typeof thread !== 'string' ||
    typeof page !== 'string' ||
    !page.startsWith('/') ||
    typeof selector !== 'string' ||
    !selector ||
    typeof text !== 'string' ||
    typeof html !== 'string' ||
    !Array.isArray(changes)
  ) {
    return null;
  }
  const valid = changes.filter(
    (c): c is SuggestedChange =>
      isObject(c) &&
      typeof c.value === 'string' &&
      STYLE_PROPS.includes(c.prop as StyleProp) &&
      (c.breakpoint === undefined || typeof c.breakpoint === 'string'),
  );
  if (!valid.length) return null;
  return { thread, page, selector, text, html, changes: valid.slice(0, MAX_SUGGESTED_CHANGES) };
}
