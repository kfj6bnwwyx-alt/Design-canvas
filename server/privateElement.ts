// An element as it was recorded for an edit, a comment, a line's end or the activity log, as others are given it. The
// inspector leaves out what is private as it writes one down (src/inspector/elementMarkup.ts); this is for what was
// written before it did, before its page marked it, or before the project named it (`.canvas/private.json`). A mark is told
// by what was recorded: the element's own markup, and its selector, which says what it is in. What a selector of the project's names only its page can say, and that page isn't here, so
// nothing is worked out: the inspector says with each element what it left out by (`leftOut`), and one recorded under
// less than is named now is given as blocks until it's picked again.

import { type DefaultTreeAdapterMap, html as html5, serialize } from 'parse5';
import type { ActivityEvent } from '../src/shared/activity.ts';
import type { BoardEnd, BoardNotes } from '../src/shared/boardNotes.ts';
import type { AskRequest } from '../src/shared/claude.ts';
import type { Thread } from '../src/shared/comment.ts';
import type { Edit } from '../src/shared/edit.ts';
import type { NamedThing } from '../src/shared/names.ts';
import { isMasked, MASKED, maskText, quietClasses, recordedUnderMark, saysPrivate } from '../src/shared/privacy.ts';
import { coversPrivate, type RecordedUnder } from '../src/shared/privateSelectors.ts';
import { parsePiece } from './parsePage.ts';
import { inside, isElement, isText, maskNode, maskTree, maskWhole, typedIn, withoutSecrets } from './privateHtml.ts';

type Node = DefaultTreeAdapterMap['node'];

/** What an element was recorded as. */
interface Recorded extends RecordedUnder {
  selector?: string;
  classes?: string;
  text: string;
  html: string;
}

const NONE: readonly string[] = [];

/**
 * Whether what an element says is open: it was recorded with all that the project names now left out, and nothing it
 * was recorded with is a recorder's mark, on it or on what it is in.
 */
const isKnownOpen = (
  el: RecordedUnder & { selector?: string; classes?: string; html?: string },
  selectors: readonly string[],
): boolean => coversPrivate(el.leftOut, selectors) && !recordedUnderMark(el);

/** Without what it was recorded under, which is the project's to know. */
function plain<T extends RecordedUnder>(el: T): T {
  if (el.leftOut === undefined) return el;
  const { leftOut: _, ...rest } = el;
  return rest as T;
}

/** The tag an element's markup starts with, or `*`. */
export const ownTag = (html: string): string => /^<([a-z][\w-]*)/i.exec(html)?.[1]?.toLowerCase() ?? '*';

/** A selector without its ids and attributes, which can be a name: tags, classes and places are what finds it. */
const withoutIds = (selector: string, html = ''): string =>
  selector
    .replace(/\[(?:"[^"]*"|[^\]])*\]/g, '')
    .split(/(\s*>>>\s*|\s*>\s*|\s+)/)
    .map((part, i, all) =>
      i % 2
        ? part
        : part.replace(/#(?:\\.|[\w-]|[\u0080-\uffff])+/g, '') || (i === all.length - 1 ? ownTag(html) : '*'),
    )
    .join('');

const maskPart = (node: Node): void => (isElement(node) ? maskWhole(node) : maskNode(node));

/** An element's markup as others are given it: the same again for what the inspector writes already. */
export function quietHtml(html: string, whole = false): string {
  if (!html) return html;
  const root = parsePiece(html);
  const before = serialize(root);
  // A `<body>` parsed by itself loses its tag, and with it a mark on it, so its text is on its own here.
  if (whole || (saysPrivate(html) && !html.includes(MASKED))) for (const node of inside(root)) maskPart(node);
  else maskTree(root);
  withoutSecrets(root, true);
  const after = serialize(root);
  return after === before ? html : after;
}

/** One that may be private, for all that can be told here: its tag, its classes and its place, and blocks. */
const inBlocks = <T extends Recorded>(el: T): T => ({
  ...el,
  html: quietHtml(el.html, true),
  text: maskText(el.text),
  ...(el.selector !== undefined && { selector: withoutIds(el.selector, el.html) }),
  ...(el.classes !== undefined && { classes: quietClasses(el.classes) }),
});

/** An element as it was recorded, its text and markup as others are given them. `selectors` are the project's. */
export function quietElement<T extends Recorded>(recorded: T, selectors: readonly string[] = NONE): T {
  const el = plain(recorded);
  if (!isKnownOpen(recorded, selectors)) return inBlocks(el);
  const html = quietHtml(el.html);
  if (html === el.html) return el;
  // Its markup is what says whether the text has that of something marked in it.
  if (isMasked(el.text)) return { ...el, html };
  return { ...el, html, text: quietText(html, el.text) };
}

/** The text as the markup now has it, where something in it was left out. */
function quietText(html: string, text: string): string {
  const said = (node: Node): string => (isText(node) ? node.value : inside(node).map(said).join(''));
  const root = parsePiece(html);
  const first = inside(root).find(isElement);
  const typed = !!first && first.namespaceURI === html5.NS.HTML && typedIn(first);
  return typed ? '' : said(root).includes('█') ? said(root).replace(/\s+/g, ' ').trim() : text;
}

/** Whether something in an element was left out for being private. */
export const isPrivate = (el: { text?: string; html?: string } | undefined): boolean =>
  !!el && (!!el.html?.includes(MASKED) || !!el.text?.includes('█'));

/* ------------------------------------------------------------------ what Claude is given */

/** An edit as Claude is given it. */
export const quietEdit = (e: Edit, selectors: readonly string[] = NONE): Edit =>
  e.element ? ({ ...e, element: quietElement(e.element, selectors) } as Edit) : e;

/** A comment thread, the element it is on as Claude is given it. */
export const quietThread = (t: Thread, selectors: readonly string[] = NONE): Thread =>
  t.anchor.kind === 'element' ? { ...t, anchor: quietElement(t.anchor, selectors) } : t;

/** A request, the element it is about as Claude is given it. */
export const quietAsk = (ask: AskRequest, selectors: readonly string[] = NONE): AskRequest =>
  ask.target?.element
    ? { ...ask, target: { ...ask.target, element: quietElement(ask.target.element, selectors) } }
    : ask;

/** An element said by its selector and text alone, on a line's end, in a name or in the log. */
function quietSaid<T extends RecordedUnder & { selector: string; text: string }>(
  said: T,
  selectors: readonly string[],
): T {
  const el = plain(said);
  if (isKnownOpen(said, selectors)) return el;
  return { ...el, selector: withoutIds(el.selector), text: maskText(el.text) };
}

/** An element at a line's end. */
const quietEnd = (end: BoardEnd, selectors: readonly string[]): BoardEnd =>
  'element' in end && end.element ? { ...end, element: quietSaid(end.element, selectors) } : end;

/** An element's name on the canvas, which starts with its text: one left out is called by its tag, as the board does. */
export function quietName(named: NamedThing, selectors: readonly string[] = NONE): NamedThing {
  const { selector, text, page, device } = named;
  if (named.kind !== 'element' || !selector || !text) return plain(named);
  const quiet = quietSaid({ ...named, selector, text }, selectors);
  if (quiet.text === text) return quiet;
  const tag = /[^\s>]+$/.exec(selector)?.[0].match(/^[a-z][\w-]*/i)?.[0] ?? 'element';
  return { ...quiet, name: [tag, page, device].join(' · ') };
}

/** An event of the activity log: what it says of an element, but not who did what, nor their words. */
export const quietEvent = (e: ActivityEvent, selectors: readonly string[] = NONE): ActivityEvent =>
  e.selector ? quietSaid(e, selectors) : plain(e);

/** The board's notes and lines, what a line's end is on as Claude is given it. */
export const quietBoardNotes = <T extends BoardNotes | null>(notes: T, selectors: readonly string[] = NONE): T =>
  notes && {
    ...notes,
    lines: notes.lines.map((l) => ({ ...l, from: quietEnd(l.from, selectors), to: quietEnd(l.to, selectors) })),
  };
