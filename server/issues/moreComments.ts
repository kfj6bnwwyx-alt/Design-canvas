// `gh issue list --json comments` gives 100 comments of an issue at most (seen on issues with 113, 151 and 231), and
// nothing says how many there are. `gh issue view <issue> --json comments` gives them all, in the same shape and order,
// so an issue the canvas keeps whose list came back at the cap is read again that way, and only those.

import { failsEverywhere, ghProblem, type RunResult, viewArgs } from './gh.ts';
import { type GhIssue, isKept, parseGhComments } from './toThreads.ts';

/** An issue whose comments past the cap couldn't be read, and why. */
export interface Incomplete {
  number: number;
  problem: string;
}

export interface Completed {
  issues: GhIssue[];
  incomplete: Incomplete[];
}

/** The issues that need a second read: ours, with a list that stopped where gh stops. */
export const needsMore = (issue: GhIssue): boolean => issue.commentsMayBeCut === true && isKept(issue);

type Read = { issue: GhIssue } | { problem: string; everywhere: boolean };

/** The issue with all of its comments, or what went wrong. */
async function readAll(issue: GhIssue, repo: string, view: (args: string[]) => Promise<RunResult>): Promise<Read> {
  const r = await view(viewArgs(issue.url));
  const problem = ghProblem(r, repo);
  if (problem) return { problem, everywhere: failsEverywhere(r) };
  const all = parseGhComments(r.stdout);
  if (!all) return { problem: "gh gave back something that isn't an issue's comments.", everywhere: false };
  // A read that came back shorter than the list did (a comment taken away between the two) is no better than the list.
  if (all.comments.length < issue.comments.length)
    return { problem: 'its comments changed while they were read.', everywhere: false };
  const { commentsMayBeCut: _cut, ...rest } = issue;
  return { issue: { ...rest, comments: all.comments, ...(all.dropped > 0 && { commentsDropped: all.dropped }) } };
}

/**
 * Read the rest of the comments of every issue that needs it, one after another. One that can't be read stays as the
 * list gave it and is named in `incomplete`; the others go on, unless the failure would be the same for all of them
 * (rate limit, signed out, no network), when the rest aren't tried and are named with the same reason. `onRead` is
 * told which of how many is being read.
 */
export async function completeComments(
  issues: GhIssue[],
  repo: string,
  view: (args: string[]) => Promise<RunResult>,
  onRead: (issue: GhIssue, at: number, of: number) => void = () => {},
): Promise<Completed> {
  const wanted = issues.filter(needsMore);
  const done = new Map<string, GhIssue>();
  const incomplete: Incomplete[] = [];
  let stoppedFor: string | null = null;
  for (const [i, issue] of wanted.entries()) {
    if (stoppedFor) {
      incomplete.push({ number: issue.number, problem: stoppedFor });
      continue;
    }
    onRead(issue, i + 1, wanted.length);
    const read = await readAll(issue, repo, view);
    if ('issue' in read) done.set(issue.url, read.issue);
    else {
      incomplete.push({ number: issue.number, problem: read.problem });
      if (read.everywhere) stoppedFor = read.problem;
    }
  }
  return { issues: issues.map((issue) => done.get(issue.url) ?? issue), incomplete };
}
