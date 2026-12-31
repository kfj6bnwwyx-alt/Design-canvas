import type { FrameModel } from '../model/board.ts';
import type { AgentSaying, AgentStatus } from '../shared/agentStatus.ts';
import type { Turn } from '../shared/claude.ts';
import { samePage } from '../shared/paths.ts';
import { runningTurns } from './runsView.ts';

/** Something Claude is working on: an element on a page, or the page as a whole. */
export interface Working {
  page: string;
  selector?: string;
}

/** What one of them is on: what the run was asked about, and the page it says it's on, which may be another one. */
function workOf(running: Turn | undefined, status: AgentStatus | null | undefined): Working[] {
  const asked = running?.page ? [{ page: running.page, ...(running.selector && { selector: running.selector }) }] : [];
  if (!status?.page) return asked;
  const said: Working = { page: status.page, ...(status.selector && { selector: status.selector }) };
  const at = asked.findIndex((w) => samePage(w.page, said.page));
  if (at < 0) return [...asked, said];
  // The run's own element wins; one only the status names is the more exact of two for the same page.
  return said.selector && !asked[at].selector ? asked.map((w, i) => (i === at ? said : w)) : asked;
}

/** A screen marks one element, so a page that two are on in different places is worked on as a whole. */
function oncePerPage(work: Working[]): Working[] {
  const pages: Working[] = [];
  for (const w of work) {
    const at = pages.findIndex((p) => samePage(p.page, w.page));
    if (at < 0) pages.push(w);
    else if (pages[at].selector !== w.selector) pages[at] = { page: pages[at].page };
  }
  return pages;
}

/**
 * What Claude is working on now: what the run in progress was asked about, and the page last said, which is all there
 * is for a session connected over MCP. With several runs going, every one of them and all that everyone says.
 */
export function workingOn(turns: Turn[], latest: AgentStatus | null, sayings: AgentSaying[] = []): Working[] {
  const running = runningTurns(turns);
  if (running.length < 2) return workOf(running[0], latest);
  const runs = running.flatMap((t) =>
    workOf(
      t,
      sayings.find((s) => s.turn === t.id),
    ),
  );
  const others = sayings.filter((s) => !running.some((t) => t.id === s.turn));
  return oncePerPage([...runs, ...others.flatMap((s) => workOf(undefined, s))]);
}

/** Each screen showing that work, by id: the element to mark in it, or null for the whole screen. */
export function workingScreens(working: Working[], frames: FrameModel[]): Record<string, string | null> {
  const marks: Record<string, string | null> = {};
  for (const w of working) {
    for (const f of frames) if (samePage(f.path, w.page)) marks[f.id] = w.selector ?? null;
  }
  return marks;
}
