// Every issue `canvas issues` can reach. GitHub's search gives 1,000 at most for one query, the most recently updated
// first, so a longer list is read in windows: when a query gives all 1,000, the next asks for those last updated at
// or before the oldest it got, and so on, until one comes back short.

import { ghProblem, ISSUE_LIMIT, listArgs, type RunResult } from './gh.ts';
import { type GhIssue, parseGhIssues } from './toThreads.ts';

/** As many windows as are read, so a repository with a very long history can't keep it running for good. */
export const MAX_WINDOWS = 10;

export type Listed =
  | { issues: GhIssue[]; windows: number; stoppedBecause?: 'windows' | 'stuck' | 'undated' }
  | { problem: string };

/** What a window ends at: the oldest time any issue in it was updated, or null when none says. */
export function oldestUpdate(issues: GhIssue[]): string | null {
  const times = issues.map((i) => i.updatedAt).filter(Boolean);
  return times.length === issues.length && times.length ? [...times].sort()[0] : null;
}

/** Add the issues not already read; how many were new. */
function addNew(into: Map<string, GhIssue>, page: GhIssue[]): number {
  let added = 0;
  for (const issue of page) {
    if (into.has(issue.url)) continue;
    into.set(issue.url, issue);
    added++;
  }
  return added;
}

/**
 * Read the repository's issues, newest update first, past the search's limit by windows of time. Stops when a window is
 * short (that was all of them), or says why it stopped: it read `MAX_WINDOWS`, a whole window shared one update time
 * so the next would be the same, or `gh` didn't say when issues were updated. `onWindow` is told how many have been read
 * whenever it is going on to an older window. With `since`, only issues updated at or after that time are read.
 */
export async function listIssues(
  repo: string,
  list: (args: string[]) => Promise<RunResult>,
  limit = ISSUE_LIMIT,
  onWindow: (read: number) => void = () => {},
  since?: string,
): Promise<Listed> {
  const all = new Map<string, GhIssue>();
  let updatedBy: string | undefined;
  for (let windows = 1; windows <= MAX_WINDOWS; windows++) {
    const listed = await list(listArgs(repo, updatedBy, limit, since));
    const problem = ghProblem(listed, repo);
    if (problem) return { problem };
    const page = parseGhIssues(listed.stdout);
    if (!page) return { problem: "gh gave back something that isn't a list of issues." };
    const added = addNew(all, page);
    if (page.length < limit) return { issues: [...all.values()], windows };
    const next = oldestUpdate(page);
    if (!next) return { issues: [...all.values()], windows, stoppedBecause: 'undated' };
    if (!added) return { issues: [...all.values()], windows, stoppedBecause: 'stuck' };
    updatedBy = next;
    // Each window of a big repository took about 45 s with the real gh, so a long list is minutes of silence otherwise.
    onWindow(all.size);
  }
  return { issues: [...all.values()], windows: MAX_WINDOWS, stoppedBecause: 'windows' };
}
