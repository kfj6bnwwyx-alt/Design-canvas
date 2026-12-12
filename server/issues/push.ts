// `canvas issues --push`: what was written on the canvas under a thread that came from an issue goes back to the issue,
// through `gh` as the pull uses it, so the canvas never holds a token. Only when asked for, and only once for each
// reply and each close: what was posted is remembered in `.canvas/issues.json`.

import type { Thread } from '../../src/shared/comment.ts';
import { formatComments } from '../comments/format.ts';
import { canvasFile, writeOwnFile } from '../ownFile.ts';
import { ghBin, ghProblem, run } from './gh.ts';
import { type PulledState, writePulled } from './pulledList.ts';
import { ghArgsFor, type Post, planPush } from './pushPlan.ts';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const issueNumber = (url: string) => `#${url.slice(url.lastIndexOf('/') + 1)}`;

/** One line on a post, for before it's made (`--check`) and after. */
function describePost(post: Post, done: boolean): string {
  const at = issueNumber(post.issue);
  if (post.kind === 'close') return `${done ? 'Closed' : 'Would close'} ${at}.`;
  const body = post.body.replace(/\s+/g, ' ');
  const quoted = body.length > 60 ? `${body.slice(0, 59)}…` : body;
  return `${done ? 'Commented on' : 'Would comment on'} ${at}: “${quoted}”`;
}

/** What the threads say once the issues are closed: the issue is closed, which a pull then agrees with. */
function withClosed(threads: Thread[], closed: Set<string>): Thread[] {
  return threads.map((t) => (t.issue && closed.has(t.issue.url) ? { ...t, issue: { ...t.issue, closed: true } } : t));
}

function tally(posts: Post[]): string {
  const comments = posts.filter((p) => p.kind === 'comment').length;
  const closes = posts.length - comments;
  return [plural(comments, 'comment'), plural(closes, 'close')].join(', ');
}

/** The note on what is never posted, or nothing. */
const leftAlone = (n: number) =>
  n
    ? `Not posted: ${plural(n, 'reply', 'replies')} from Claude or the canvas. Only what a person wrote here is.\n`
    : '';

/**
 * Post what hasn't been, in the threads' order. Each success is written down at once, so a stop halfway (a failure,
 * or the person's ^C) leaves what was done remembered and what wasn't to do next time. Returns the exit code.
 */
export async function pushToGithub(
  project: string,
  repo: string,
  check: boolean,
  have: Thread[],
  before: PulledState,
  out: (text: string) => void,
  fail: (text: string) => number,
): Promise<number> {
  const plan = planPush(have, repo, before.pushed);
  if (!plan.posts.length) {
    out(`Nothing to post to ${repo}.\n${leftAlone(plan.notPosted)}`);
    return 0;
  }
  if (check) {
    out(`${plan.posts.map((p) => describePost(p, false)).join('\n')}\n${leftAlone(plan.notPosted)}`);
    return 0;
  }
  const pushed = [...before.pushed];
  const closed = new Set<string>();
  const done: Post[] = [];
  for (const post of plan.posts) {
    const r = await run(ghBin(), ghArgsFor(post));
    const problem = ghProblem(r, repo);
    if (problem) {
      await finish(project, have, before, pushed, closed);
      return fail(
        `${problem}\nPosted before it stopped: ${tally(done)}. The rest wasn't, and the next --push does it.`,
      );
    }
    pushed.push(post.key);
    done.push(post);
    if (post.kind === 'close') closed.add(post.issue);
    await writePulled(project, before.pulled, pushed);
    out(`${describePost(post, true)}\n`);
  }
  await finish(project, have, before, pushed, closed);
  out(`Posted ${tally(done)} to ${repo}.\n${leftAlone(plan.notPosted)}`);
  return 0;
}

/** Remember what was posted, and mark the threads whose issues were closed. */
async function finish(
  project: string,
  have: Thread[],
  before: PulledState,
  pushed: string[],
  closed: Set<string>,
): Promise<void> {
  await writePulled(project, before.pulled, pushed);
  if (closed.size)
    await writeOwnFile(project, canvasFile(project, 'comments.json'), formatComments(withClosed(have, closed)));
}
