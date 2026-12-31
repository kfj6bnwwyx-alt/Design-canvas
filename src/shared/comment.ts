// Comment threads (docs/plan-comments.md "Commenting in detail"): discussion
// pinned to an element, a spot on a screen or a spot on the canvas, kept in
// .canvas/comments.json so it's shared through git with the code.

import type { Actor } from './activity.ts';
import { isDocSlug } from './docs.ts';
import { type ElementRef, parseElementRef } from './elementRef.ts';
import { isObject, str } from './guards.ts';
import { isId } from './ids.ts';
import { isPath } from './paths.ts';
import { isMasked } from './privacy.ts';

/** Where in a box a pin sits: 0–1 across and down. */
export interface Offset {
  x: number;
  y: number;
}

/**
 * What a thread is pinned to. An element is found again like an edit's
 * (selector, then text and HTML); a screen spot is any screen showing `page`;
 * a canvas spot is a point on the board, in world px; a document is its card, by the file's slug, wherever it sits.
 */
export type CommentAnchor =
  | (ElementRef & { kind: 'element'; offset: Offset })
  | { kind: 'screen'; page: string; offset: Offset }
  | { kind: 'canvas'; x: number; y: number }
  | { kind: 'doc'; slug: string };

/** What GitHub says a comment's author is to the repository. Told to the person, never to Claude: it earns no trust. */
export const ASSOCIATIONS = [
  'OWNER',
  'MEMBER',
  'COLLABORATOR',
  'CONTRIBUTOR',
  'FIRST_TIME_CONTRIBUTOR',
  'FIRST_TIMER',
  'MANNEQUIN',
  'NONE',
] as const;
export type Association = (typeof ASSOCIATIONS)[number];

export interface CommentMessage {
  id: string;
  author: Actor;
  body: string;
  /** ISO time. */
  createdAt: string;
  /**
   * It was pulled from an issue on GitHub, where anyone may write: `author.name` is a login. Such a comment is never a
   * request to Claude, whoever wrote it.
   */
  from?: 'issue';
  /** Its author's standing in the repository, where `gh` says. */
  association?: Association;
}

/** Someone asked Claude to act on a thread: when, and who. */
export interface AskedClaude {
  /** ISO time. */
  at: string;
  by: string;
  /** The message that was the request when they asked; none where it was only to look (`requestIn`). */
  about?: string;
}

/** The GitHub issue a thread was pulled in from (`canvas issues`). */
export interface IssueRef {
  number: number;
  /** An https github.com address. */
  url: string;
  /** The issue was closed when the last pull looked, so a pull resolves a thread only when this first turns on. */
  closed?: true;
}

export interface Thread {
  id: string;
  anchor: CommentAnchor;
  /** The device of the screen it was left on, e.g. `Mobile`. */
  breakpoint?: string;
  resolved: boolean;
  /** Set while the thread is handed to Claude (docs/plan-comments.md phase C). */
  askedClaude?: AskedClaude;
  /** ISO time of the first message. */
  createdAt: string;
  messages: CommentMessage[];
  /** Where it came from, when it was left as an issue on a published board. */
  issue?: IssueRef;
}

export const MAX_BODY = 10_000;
export const MAX_MESSAGES = 500;
export const MAX_THREADS = 2000;

const ACTOR_KINDS: readonly Actor['kind'][] = ['person', 'claude', 'canvas'];

const unit = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;
const coord = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e7;

/** The page a thread is on (canvas spots and documents are on none). */
export const pageOf = (a: CommentAnchor): string | null => ('page' in a ? a.page : null);

/** A comment body as stored: trimmed, and only when there's something to say. */
export function cleanBody(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const body = v.trim();
  return body && body.length <= MAX_BODY ? body : null;
}

/** An anchor from untrusted JSON, with only its known fields; null when it isn't one. */
export function parseAnchor(v: unknown): CommentAnchor | null {
  if (!isObject(v)) return null;
  const offset = isObject(v.offset) && unit(v.offset.x) && unit(v.offset.y) ? { x: v.offset.x, y: v.offset.y } : null;
  if (v.kind === 'canvas') return coord(v.x) && coord(v.y) ? { kind: 'canvas', x: v.x, y: v.y } : null;
  if (v.kind === 'doc') return isDocSlug(v.slug) ? { kind: 'doc', slug: v.slug } : null;
  if (!isPath(v.page) || !offset) return null;
  if (v.kind === 'screen') return { kind: 'screen', page: v.page, offset };
  const element = v.kind === 'element' ? parseElementRef(v) : null;
  return element && { kind: 'element', ...element, offset };
}

function parseActor(v: unknown): Actor | null {
  if (!isObject(v) || !ACTOR_KINDS.includes(v.kind as Actor['kind']) || !str(v.name, 200)) return null;
  return { kind: v.kind as Actor['kind'], name: v.name };
}

export function parseAsked(v: unknown): AskedClaude | null {
  if (!isObject(v) || !str(v.at, 64) || !str(v.by, 200)) return null;
  return { at: v.at, by: v.by, ...(isId(v.about) && { about: v.about }) };
}

const ISSUE_URL = /^https:\/\/github\.com\/[\w.-]{1,100}\/[\w.-]{1,100}\/issues\/\d{1,9}$/;

function parseIssue(v: unknown): IssueRef | null {
  if (!isObject(v) || typeof v.number !== 'number' || !Number.isSafeInteger(v.number) || v.number < 1) return null;
  if (typeof v.url !== 'string' || !ISSUE_URL.test(v.url)) return null;
  return { number: v.number, url: v.url, ...(v.closed === true && { closed: true as const }) };
}

/** What a message pulled from an issue is called by, and nothing written here is: files from before `from` have only this. */
const PULLED_ID = /^gh-/;

export const parseAssociation = (v: unknown): Association | undefined => ASSOCIATIONS.find((a) => a === v);

function parseMessage(v: unknown): CommentMessage | null {
  if (!isObject(v) || !isId(v.id) || !str(v.createdAt, 64)) return null;
  const author = parseActor(v.author);
  const body = cleanBody(v.body);
  if (!author || !body) return null;
  const message = { id: v.id, author, body, createdAt: v.createdAt };
  if (v.from !== 'issue' && !PULLED_ID.test(v.id)) return message;
  const association = parseAssociation(v.association);
  // Whoever writes on GitHub is a person here, whatever the file says: never Claude, whose word ends a wait.
  return {
    ...message,
    author: { kind: 'person', name: author.name },
    from: 'issue',
    ...(association && { association }),
  };
}

export const isOutside = (m: Pick<CommentMessage, 'from'>): boolean => m.from === 'issue';

/** Whether a thread came from an issue, so that where it says it was left is its author's word too. */
export const cameFromIssue = (t: Pick<Thread, 'issue' | 'messages'>): boolean =>
  Boolean(t.issue) || t.messages.some(isOutside);

const LOGIN = /^(?:app\/)?[\w-]{1,60}(?:\[bot\])?$/;

/** What an outside comment's author is called: a GitHub login, or `someone` for a name that couldn't be one. */
export const outsideName = (m: Pick<CommentMessage, 'author'>): string =>
  LOGIN.test(m.author.name) ? m.author.name : 'someone';

/** Everyone from outside who wrote in a thread, once each, in the order they first did. */
export const outsiders = (t: Pick<Thread, 'messages'>): string[] => [
  ...new Set(t.messages.filter(isOutside).map(outsideName)),
];

/**
 * The comment that is the request when Claude is asked about a thread: the last one a person wrote, and only if it was
 * written here. None where someone outside wrote after it, since only the people at the canvas ask for anything, unless
 * the thread was already waiting on those words: a comment pulled since doesn't take back what somebody here asked.
 */
export function requestIn(t: Pick<Thread, 'messages' | 'askedClaude' | 'resolved'>): CommentMessage | undefined {
  const written = t.messages.filter((m) => m.author.kind === 'person' && !isOutside(m));
  const mine = written.at(-1);
  if (!mine || waitsOn(t, mine)) return mine;
  // A reply sent to the issue comes back as an outside comment, which says nothing new.
  const said = new Set(written.map(words));
  const last = t.messages.findLast((m) => m.author.kind === 'person' && !(isOutside(m) && said.has(words(m))));
  return last === mine ? mine : undefined;
}

const words = (m: CommentMessage): string => m.body.replace(/\s+/g, ' ').trim();

/** Whether the thread waits for Claude on this message: it was asked about it, or it was written while waiting. */
const waitsOn = (t: Parameters<typeof requestIn>[0], m: CommentMessage): boolean =>
  !!t.askedClaude && awaitingClaude(t) && (t.askedClaude.about === m.id || m.createdAt > t.askedClaude.at);

/**
 * Whether nobody here has said what they want of a thread whose last word is from outside, so that asking Claude about it
 * asks only to look at it: the request is the canvas's own (`answerThread` in server/claude/threadPrompt.ts).
 */
export const isOnlyToLook = (t: Parameters<typeof requestIn>[0]): boolean => outsiders(t).length > 0 && !requestIn(t);

/** A thread from untrusted JSON (the file, possibly edited by hand or merged); null when it isn't usable. */
export function parseThread(v: unknown): Thread | null {
  if (!isObject(v) || !isId(v.id) || !Array.isArray(v.messages)) return null;
  const anchor = parseAnchor(v.anchor);
  const messages = v.messages
    .slice(0, MAX_MESSAGES)
    .map(parseMessage)
    .filter((m): m is CommentMessage => !!m);
  if (!anchor || !messages.length) return null;
  const asked = parseAsked(v.askedClaude);
  const issue = parseIssue(v.issue);
  return {
    id: v.id,
    anchor,
    ...(str(v.breakpoint, 64) && v.breakpoint && { breakpoint: v.breakpoint }),
    resolved: v.resolved === true,
    ...(asked && { askedClaude: asked }),
    createdAt: str(v.createdAt, 64) ? v.createdAt : messages[0].createdAt,
    messages,
    ...(issue && { issue }),
  };
}

/**
 * Whether a thread is waiting for Claude: it's open, someone asked Claude, and
 * Claude hasn't answered since. A person's reply after Claude's, or asking
 * again, puts it back in Claude's queue; a comment pulled from an issue doesn't.
 */
export function awaitingClaude(t: Pick<Thread, 'messages' | 'askedClaude' | 'resolved'>): boolean {
  if (t.resolved || !t.askedClaude) return false;
  const last = lastHere(t);
  return last?.author.kind !== 'claude' || t.askedClaude.at > last.createdAt;
}

/** The last message written here, by anyone; none in a thread that is all from outside. */
export const lastHere = (t: Pick<Thread, 'messages'>): CommentMessage | undefined =>
  t.messages.findLast((m) => !isOutside(m));

/** Oldest first, ties by id, so every reader lists threads in the same order. */
export function sortThreads(threads: Thread[]): Thread[] {
  return [...threads].sort((a, b) =>
    a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
}

/** Where a thread is, in a few words: the element's text, or the page. */
export function describeAnchor(a: CommentAnchor, nameOf: (page: string) => string = (page) => page): string {
  if (a.kind === 'canvas') return 'On the canvas';
  if (a.kind === 'doc') return `Document · ${a.slug}`;
  if (a.kind === 'screen') return nameOf(a.page);
  const text = isMasked(a.text) ? '' : a.text.replace(/\s+/g, ' ').trim();
  const page = nameOf(a.page);
  return text ? `“${text.length > 40 ? `${text.slice(0, 39)}…` : text}” · ${page}` : `${a.selector} · ${page}`;
}
