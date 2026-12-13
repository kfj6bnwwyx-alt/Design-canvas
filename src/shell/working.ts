import type { AgentStatus } from '../shared/agentStatus.ts';
import type { Turn } from '../shared/claude.ts';
import { samePage } from '../shared/paths.ts';
import type { FrameModel } from './board.ts';

/** Something Claude is working on: an element on a page, or the page as a whole. */
export interface Working {
  page: string;
  selector?: string;
}

/**
 * What Claude is working on now: what the run in progress was asked about, and the page it says it's on, which may be
 * another one, and is all there is for a session connected over MCP.
 */
export function workingOn(turns: Turn[], status: AgentStatus | null): Working[] {
  const running = turns.find((t) => t.status === 'running');
  const asked = running?.page ? [{ page: running.page, ...(running.selector && { selector: running.selector }) }] : [];
  if (!status?.page) return asked;
  const said: Working = { page: status.page, ...(status.selector && { selector: status.selector }) };
  const at = asked.findIndex((w) => samePage(w.page, said.page));
  if (at < 0) return [...asked, said];
  // The run's own element wins; one only the status names is the more exact of two for the same page.
  return said.selector && !asked[at].selector ? asked.map((w, i) => (i === at ? said : w)) : asked;
}

/** Each screen showing that work, by id: the element to mark in it, or null for the whole screen. */
export function workingScreens(working: Working[], frames: FrameModel[]): Record<string, string | null> {
  const marks: Record<string, string | null> = {};
  for (const w of working) {
    for (const f of frames) if (samePage(f.path, w.page)) marks[f.id] = w.selector ?? null;
  }
  return marks;
}
