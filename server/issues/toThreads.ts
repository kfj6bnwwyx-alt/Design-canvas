// What `gh issue list --json number,title,body,author,createdAt,state,url,comments` gives, as comment threads.

import {
  type Association,
  type CommentMessage,
  cleanBody,
  MAX_BODY,
  MAX_MESSAGES,
  parseAssociation,
  type Thread,
} from '../../src/shared/comment.ts';
import { isObject } from '../../src/shared/guards.ts';
import { isId } from '../../src/shared/ids.ts';
import { readIssueComment } from '../../src/shared/issueComment.ts';

interface GhComment {
  id: string;
  author: string;
  body: string;
  createdAt: string;
  /** Its author's standing in the repository. `gh` gives it with each comment, and not for who opened the issue. */
  association?: Association;
}

export interface GhIssue {
  number: number;
  title: string;
  body: string;
  author: string;
  createdAt: string;
  /** When it last changed; the next window of a long list starts from the oldest of these. */
  updatedAt: string;
  closed: boolean;
  url: string;
  comments: GhComment[];
  /** Comments past the most a thread holds, which weren't kept. */
  commentsDropped?: number;
  /** The list gave as many comments as it ever does for one issue, so there may be later ones: `moreComments.ts` reads them. */
  commentsMayBeCut?: boolean;
}

const MAX_ISSUES = 1000;
/** The most comments `gh issue list` gives for one issue (seen on issues with 113, 151 and 231): the rest aren't sent. */
export const GH_COMMENT_CAP = 100;
const NAME_MAX = 200;
const UNKNOWN_AUTHOR = 'someone';
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/** The login of an author object; GitHub gives none for a deleted account. */
function login(v: unknown): string {
  return (isObject(v) && text(v.login, NAME_MAX)) || UNKNOWN_AUTHOR;
}

function parseComment(v: unknown): GhComment | null {
  if (!isObject(v)) return null;
  const association = parseAssociation(v.authorAssociation);
  return {
    ...(association && { association }),
    id: text(v.id, 200),
    author: login(v.author),
    body: text(v.body, MAX_BODY * 2),
    createdAt: text(v.createdAt, 64),
  };
}

/** A list of comments is an array, or `{ nodes }` in the GraphQL shape. */
function commentList(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  return isObject(v) && Array.isArray(v.nodes) ? v.nodes : [];
}

/** The comments a thread has room for, and how many more there were. */
function keptComments(listed: unknown[]): { comments: GhComment[]; dropped: number } {
  const comments = listed
    .slice(0, MAX_MESSAGES)
    .map(parseComment)
    .filter((c): c is GhComment => !!c);
  return { comments, dropped: Math.max(0, listed.length - MAX_MESSAGES) };
}

/** An issue's comments out of `gh issue view --json comments`; null when it isn't that. */
export function parseGhComments(json: string): { comments: GhComment[]; dropped: number } | null {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  return isObject(data) && Array.isArray(data.comments) ? keptComments(data.comments) : null;
}

function parseIssue(v: unknown): GhIssue | null {
  if (!isObject(v) || typeof v.number !== 'number' || !Number.isSafeInteger(v.number) || v.number < 1) return null;
  const listed = commentList(v.comments);
  const { comments, dropped } = keptComments(listed);
  return {
    ...(dropped > 0 && { commentsDropped: dropped }),
    ...(listed.length >= GH_COMMENT_CAP && { commentsMayBeCut: true }),
    number: v.number,
    title: text(v.title, 1000),
    body: text(v.body, 100_000),
    author: login(v.author),
    createdAt: text(v.createdAt, 64),
    updatedAt: text(v.updatedAt, 64),
    closed: typeof v.state === 'string' && v.state.toUpperCase() === 'CLOSED',
    url: text(v.url, 500),
    comments,
  };
}

/** The issues out of `gh`'s JSON; null when it isn't a list. */
export function parseGhIssues(json: string): GhIssue[] | null {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(data)) return null;
  return data
    .slice(0, MAX_ISSUES)
    .map(parseIssue)
    .filter((i): i is GhIssue => !!i);
}

const clip = (v: string) => v.slice(0, MAX_BODY);

/** A comment's id: its own when GitHub gave one that fits, else its place in the issue. */
const commentId = (issue: number, c: GhComment, position: number) =>
  c.id && isId(`gh-${issue}-${c.id}`) ? `gh-${issue}-${c.id}` : `gh-${issue}-${position + 1}`;

function messagesOf(issue: GhIssue, first: string): CommentMessage[] {
  const out: CommentMessage[] = [
    {
      id: `gh-${issue.number}`,
      author: { kind: 'person', name: issue.author },
      body: first,
      createdAt: issue.createdAt,
      from: 'issue',
    },
  ];
  issue.comments.forEach((c, i) => {
    const body = cleanBody(clip(c.body));
    if (body)
      out.push({
        id: commentId(issue.number, c, i),
        author: { kind: 'person', name: c.author },
        body,
        createdAt: c.createdAt,
        from: 'issue',
        ...(c.association && { association: c.association }),
      });
  });
  return out;
}

/** As `parseThread` keeps an issue's address: a thread is matched to its issue by it, so one it would drop is no use. */
const ISSUE_URL = /^https:\/\/github\.com\/[\w.-]{1,100}\/[\w.-]{1,100}\/issues\/\d{1,9}$/;

/** A thread pulled from an issue, and how many of its messages there was no room for. */
interface PulledThread {
  thread: Thread;
  leftOut: number;
  /** The document's card, for a comment on one (renamedDocs.ts). */
  card?: string;
  /** The id of the screen it was left on (savedPages.ts). */
  screen?: string;
}

/** Whether an issue is one the canvas keeps: a block of ours in its body, and an address a thread can be matched by. */
export const isKept = (issue: GhIssue): boolean => !!readIssueComment(issue.body) && ISSUE_URL.test(issue.url);

/**
 * The thread an issue stands for; null when its body has no block of ours to read, or it isn't an issue on GitHub. Its
 * id is the number's, which the merge makes unique among the threads already there.
 */
export function issueToThread(issue: GhIssue): PulledThread | null {
  const read = readIssueComment(issue.body);
  if (!read || !ISSUE_URL.test(issue.url)) return null;
  const first = cleanBody(clip(read.text)) ?? cleanBody(clip(issue.title)) ?? '(no title)';
  const messages = messagesOf(issue, first);
  const thread: Thread = {
    id: `gh-${issue.number}`,
    anchor: read.anchor,
    ...(read.breakpoint && { breakpoint: read.breakpoint }),
    resolved: issue.closed,
    createdAt: issue.createdAt,
    messages: messages.slice(0, MAX_MESSAGES),
    issue: { number: issue.number, url: issue.url, ...(issue.closed && { closed: true as const }) },
  };
  return {
    thread,
    ...(read.card && { card: read.card }),
    ...(read.screen && { screen: read.screen }),
    leftOut: Math.max(0, messages.length - MAX_MESSAGES) + (issue.commentsDropped ?? 0),
  };
}
