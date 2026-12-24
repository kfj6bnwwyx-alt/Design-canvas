import { MAX_SELECTOR } from './elementRef.ts';

/** What Claude is doing right now, as the canvas shows it. */
export interface AgentStatus {
  text: string;
  /** The page it's working on, for the marker on that page's screen. */
  page?: string;
  /** The element on that page it's working on: the marker sits on it, and the screen marks it as Claude's work. */
  selector?: string;
}

export const MAX_STATUS = 120;

/** A status from the server; null clears it, as does anything malformed. */
export function parseAgentStatus(data: unknown): AgentStatus | null {
  if (typeof data !== 'object' || data === null) return null;
  const { text, page, selector } = data as { text?: unknown; page?: unknown; selector?: unknown };
  if (typeof text !== 'string' || !text.trim()) return null;
  const status: AgentStatus = { text: text.trim().slice(0, MAX_STATUS) };
  if (typeof page === 'string' && page.startsWith('/') && !page.startsWith('//')) {
    status.page = page;
    // An element is on a page, so one named with no page is nowhere.
    if (typeof selector === 'string' && selector.trim() && selector.length <= MAX_SELECTOR) status.selector = selector;
  }
  return status;
}

/** One of everyone who says what they're doing: a run the board started, by its turn, or a connected session. */
export interface AgentSaying extends AgentStatus {
  /** The turn whose run says it; missing for a session, which the board can't tell from another. */
  turn?: string;
}

/** What everyone says, the latest last, from a server event; anything malformed is left out. */
export function parseAgentSayings(data: unknown): AgentSaying[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((one: unknown) => {
    const status = parseAgentStatus(one);
    const { turn } = (one ?? {}) as { turn?: unknown };
    return status ? [{ ...status, ...(typeof turn === 'string' && { turn }) }] : [];
  });
}
