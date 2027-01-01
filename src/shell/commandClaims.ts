// Claiming what Claude asks of the board. Every open tab hears each request (add_note, draw_line, add_screen, ...), and
// each claims it from the server before acting: the server gives it to the first, so two tabs make one note, and the
// tab that acted is the one that answers Claude. A tab that lost shows its old board until it reloads. Nothing the
// server answers is trusted.

import { isObject } from '../shared/guards.ts';
import { acting } from './pageKey.ts';
import { TAB_ID } from './tabId.ts';

const CLAIM = '/__canvas/api/commands/claim';

/** The id the server gave a request, or null for an event that carries none. */
function requestIdOf(data: unknown): string | null {
  return isObject(data) && typeof data.requestId === 'string' ? data.requestId : null;
}

/**
 * Whether this tab may act on an event from the server. An event with no request id is the tab's own to act on. If the
 * server can't be asked, no: a request nobody claimed ends as unanswered for Claude, where acting without the claim
 * could put a second note on the board.
 */
export async function claimCommand(data: unknown, post: typeof acting = acting): Promise<boolean> {
  const id = requestIdOf(data);
  if (id === null) return true;
  try {
    const res = await post(CLAIM, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, tab: TAB_ID }),
    });
    if (!res.ok) return false;
    const answer: unknown = await res.json().catch(() => null);
    return isObject(answer) && answer.won === true;
  } catch {
    return false;
  }
}
