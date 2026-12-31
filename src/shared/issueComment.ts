// A comment left on a published board (SPEC.md phase 8, "Comments through GitHub issues"): the viewer can't write
// anywhere, so it opens GitHub's new-issue form filled in, and `canvas issues` reads the issue back as a thread.
// The issue's body carries the anchor in a block GitHub doesn't show; strangers write these, so reading checks all.

import { type CommentAnchor, describeAnchor, pageOf, parseAnchor } from './comment.ts';
import { isObject } from './guards.ts';
import { isId } from './ids.ts';
import { isRepository } from './published.ts';
import { clip } from './text.ts';

/** What the viewer knows about where the comment was left. */
export interface IssueComment {
  anchor: CommentAnchor;
  /** The device of the screen, e.g. `Mobile`. */
  breakpoint?: string;
  /** The screen's label. */
  screen: string;
  /** Its id on the board: two screens can read alike on a published one, where a page's address has no values. */
  screenId?: string;
  /** A short name for the element, if there is one. */
  element?: string;
  /** The document's title, for a comment on one: said in place of a screen. */
  document?: string;
  /** The document's card: its id stays when the file is renamed, so a pull can find the document again. */
  card?: string;
  /** The board's own address, if known. */
  board?: string;
  /** Text selected in the document, already a Markdown quote (docQuote.ts); it goes above where the person writes. */
  quote?: string;
}

/** What `readIssueComment` finds in an issue's body. */
interface ReadComment {
  anchor: CommentAnchor;
  breakpoint?: string;
  card?: string;
  /** The id of the screen it was left on. */
  screen?: string;
  /** What the person wrote, trimmed; empty when they left the invitation as it was. */
  text: string;
}

const ISSUE_LABEL = 'canvas';
/** The first line of the body, for the person to write over. */
export const INVITATION = 'Write your comment here in place of this line.';

const MAX_URL = 6000;
const MAX_TITLE = 150;
const MAX_LINE = 200;
const MAX_BOARD = 300;
const MAX_BLOCK = 30_000;
const BLOCK_VERSION = 1;
const BLOCK = /<!-- canvas-comment (\{[\s\S]*?\}) -->/g;
const FOOTER = /(^|\n)---\n(?:(?:Screen|Document|Page|Element|Board): [^\n]*(?:\n|$))+/;

const oneLine = (v: string, max: number) => {
  const s = v.replace(/\s+/g, ' ').trim();
  return clip(s, max);
};

/** The start of a string, never cutting a character in two. */
const head = (v: string, n: number) => {
  const cut = v.slice(0, n);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
};

/** JSON that can sit inside an HTML comment: no `<`, `>` or `--`, written as \u escapes (only strings hold them). */
function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/--/g, '-\\u002d');
}

/** The footer's first line: the document, or the screen and its device. */
function whereLine(c: IssueComment): string {
  if (c.document !== undefined) return `Document: ${oneLine(c.document, MAX_LINE) || 'untitled'}`;
  return `Screen: ${oneLine(c.screen, MAX_LINE) || 'unnamed'}${c.breakpoint ? ` (${oneLine(c.breakpoint, 64)})` : ''}`;
}

function footer(c: IssueComment): string {
  const page = pageOf(c.anchor);
  const board = c.board && c.board.length <= MAX_BOARD && /^https?:\/\//.test(c.board) && URL.canParse(c.board);
  const lines = [
    whereLine(c),
    page && `Page: ${oneLine(page, MAX_LINE)}`,
    c.element && `Element: ${oneLine(c.element, MAX_LINE)}`,
    board && `Board: ${c.board}`,
  ];
  return `---\n${lines.filter(Boolean).join('\n')}`;
}

function bodyOf(c: IssueComment, anchor: CommentAnchor): string {
  const block = safeJson({
    v: BLOCK_VERSION,
    anchor,
    ...(c.breakpoint && { breakpoint: c.breakpoint }),
    ...(c.card && { card: c.card }),
    ...(c.screenId && { screen: c.screenId }),
  });
  return `${c.quote ?? ''}${INVITATION}\n\n${footer(c)}\n\n<!-- canvas-comment ${block} -->\n`;
}

function titleOf(anchor: CommentAnchor): string {
  const what = anchor.kind === 'canvas' ? 'the canvas' : describeAnchor(anchor);
  return oneLine(`Comment on ${what}`, MAX_TITLE);
}

/** The anchor with its html and text cut to these shares, the selector whole. */
function shortened(a: CommentAnchor, html: number, text: number): CommentAnchor {
  if (a.kind !== 'element') return a;
  return {
    ...a,
    html: head(a.html, Math.floor(a.html.length * html)),
    text: head(a.text, Math.floor(a.text.length * text)),
  };
}

/** Html goes first, then text, as the pull finds an element by selector, then text, then html. */
const SHARES: [number, number][] = [
  [1, 1],
  [0.5, 1],
  [0.25, 1],
  [0.1, 1],
  [0, 1],
  [0, 0.5],
  [0, 0.2],
  [0, 0],
];

function formUrl(repository: string, title: string, body: string): string {
  const q = (v: string) => encodeURIComponent(v);
  return `${repository}/issues/new?title=${q(title)}&labels=${ISSUE_LABEL}&body=${q(body)}`;
}

/** An element whose selector alone won't fit is pinned as the screen's page instead. */
const asScreen = (a: CommentAnchor): CommentAnchor =>
  a.kind === 'element' ? { kind: 'screen', page: a.page, offset: a.offset } : a;

/** How much of a page's address goes in when even the page as a whole won't fit: a page's script names it. */
const MAX_PAGE = 500;

/** The anchor with its page cut short, as a last resort: it may no longer name a page the board has. */
const shortPage = (a: CommentAnchor): CommentAnchor =>
  'offset' in a ? { kind: 'screen', page: head(a.page, MAX_PAGE), offset: a.offset } : a;

/** The address that opens GitHub's new-issue form, filled in and under what browsers and GitHub accept. */
export function issueUrl(repository: string, comment: IssueComment): string {
  if (!isRepository(repository)) throw new Error(`Not a GitHub repository: ${repository}`);
  const title = titleOf(comment.anchor);
  let url = '';
  for (const [html, text] of SHARES) {
    url = formUrl(repository, title, bodyOf(comment, shortened(comment.anchor, html, text)));
    if (url.length <= MAX_URL) return url;
  }
  // The quote is the next to go: the anchor matters more.
  const bare = { ...comment, quote: undefined };
  url = formUrl(repository, title, bodyOf(bare, asScreen(comment.anchor)));
  return url.length <= MAX_URL ? url : formUrl(repository, title, bodyOf(bare, shortPage(comment.anchor)));
}

function readBlock(json: string): Omit<ReadComment, 'text'> | null {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isObject(data) || data.v !== BLOCK_VERSION) return null;
  const anchor = parseAnchor(data.anchor);
  if (!anchor) return null;
  const bp = data.breakpoint;
  const breakpoint = typeof bp === 'string' && bp && bp.length <= 64 ? bp : undefined;
  const card = isId(data.card) ? data.card : undefined;
  const screen = isId(data.screen) ? data.screen : undefined;
  return { anchor, ...(breakpoint && { breakpoint }), ...(card && { card }), ...(screen && { screen }) };
}

/** The anchor and breakpoint out of an issue's body, and the person's own words; null when there's no block to trust. */
export function readIssueComment(body: string): ReadComment | null {
  const text = body.replace(/\r\n?/g, '\n');
  const blocks = [...text.matchAll(BLOCK)];
  // One block is ours; a second means someone is pasting their own in.
  if (blocks.length !== 1 || blocks[0][1].length > MAX_BLOCK) return null;
  const found = readBlock(blocks[0][1]);
  if (!found) return null;
  const words = text.replace(BLOCK, '').replace(FOOTER, '$1').replace(INVITATION, '').trim();
  return { ...found, text: words };
}
