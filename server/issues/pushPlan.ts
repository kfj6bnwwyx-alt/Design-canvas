// What `canvas issues --push` would post to GitHub: the replies written on the canvas under a thread that came from an
// issue, and the closing of an issue whose thread was marked complete here. Plain decisions, kept apart from running
// `gh` (push.ts) so they can be tested.

import { type CommentMessage, isOutside, type Thread } from '../../src/shared/comment.ts';

/** One thing to do on GitHub. `key` is what `.canvas/issues.json` remembers once it's done, so it's never done twice. */
export type Post =
  | { kind: 'comment'; key: string; thread: string; issue: string; body: string }
  | { kind: 'close'; key: string; thread: string; issue: string };

interface PushPlan {
  posts: Post[];
  /** Replies of Claude's or the canvas's own, which are never posted: only what a person wrote is. */
  notPosted: number;
}

/** Pulled messages carry the issue's own ids; these are the ones written here. */
const isPulled = (m: CommentMessage) => isOutside(m) || m.id.startsWith('gh-');

export const commentKey = (issue: string, message: string) => `${issue}#${message}`;
export const closeKey = (issue: string) => `${issue}#closed`;

/** An issue of the repository `canvas issues` is run for, and no other: a file in git must not send a post anywhere else. */
const inRepo = (url: string, repo: string) => url.startsWith(`https://github.com/${repo}/issues/`);

function postsFor(thread: Thread, repo: string, pushed: ReadonlySet<string>): { posts: Post[]; notPosted: number } {
  const issue = thread.issue;
  if (!issue || !inRepo(issue.url, repo)) return { posts: [], notPosted: 0 };
  const posts: Post[] = [];
  let notPosted = 0;
  for (const m of thread.messages) {
    if (isPulled(m) || pushed.has(commentKey(issue.url, m.id))) continue;
    if (m.author.kind === 'person')
      posts.push({
        kind: 'comment',
        key: commentKey(issue.url, m.id),
        thread: thread.id,
        issue: issue.url,
        body: m.body,
      });
    else notPosted++;
  }
  if (thread.resolved && !issue.closed && !pushed.has(closeKey(issue.url)))
    posts.push({ kind: 'close', key: closeKey(issue.url), thread: thread.id, issue: issue.url });
  return { posts, notPosted };
}

/** What to post, in the threads' order, comments before the close that follows them. */
export function planPush(threads: Thread[], repo: string, pushed: readonly string[]): PushPlan {
  const done = new Set(pushed);
  const plan: PushPlan = { posts: [], notPosted: 0 };
  for (const thread of threads) {
    const one = postsFor(thread, repo, done);
    plan.posts.push(...one.posts);
    plan.notPosted += one.notPosted;
  }
  return plan;
}

/** `gh`'s arguments for a post. The issue is named by its address, which `gh` reads the repository from. */
export const ghArgsFor = (post: Post): string[] =>
  post.kind === 'comment' ? ['issue', 'comment', post.issue, '--body', post.body] : ['issue', 'close', post.issue];
