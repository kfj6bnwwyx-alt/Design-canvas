// Edits Claude suggests for a comment thread through the MCP tool suggest_edits
// (docs/plan-comments.md phase C): the server forwards them to the open canvas,
// which previews them as unsent edits on the thread's element.

import { STYLE_PROPS, type StyleProp } from './protocol.ts';

export interface SuggestedChange {
  prop: StyleProp;
  /** A CSS value: `16px`, `600`. */
  value: string;
  /** Limit the change to one device's range: `Mobile`, `Tablet`, `Laptop` or `Desktop`. */
  breakpoint?: string;
}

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

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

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
