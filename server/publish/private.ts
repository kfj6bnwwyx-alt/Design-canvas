// What a published board says of the pages it shows, with what is private left out (SPEC.md, "What is left out of a
// copy of a page"): the addresses, which can hold what a page was asked for, and the elements that comments and lines
// are on. Its pictures and drafts are masked where they are made (privateCover.ts, draftPage.ts), by the same rule.

import type { Board, Connector, ConnectorEnd, FrameModel } from '../../src/model/board.ts';
import { endKey } from '../../src/model/lineEnds.ts';
import type { Thread } from '../../src/shared/comment.ts';
import type { ElementRef } from '../../src/shared/elementRef.ts';
import { samePage } from '../../src/shared/paths.ts';
import { isMasked, openingTag, publicPage, saysPrivate, withoutSecretQuery } from '../../src/shared/privacy.ts';
import { plural } from '../../src/shared/text.ts';
import { quietElement } from '../privateHtml.ts';
import type { CaptureResult } from './capture.ts';
import type { Plan } from './sources.ts';

/** A page's address as the board has it. */
export type PageName = (page: string) => string;

/**
 * How the board writes each page's address. A page shown as a picture is only named, so what its query was given is
 * left out. A page framed live is loaded by its address, so that keeps all but what is named like a secret; and any
 * other screen, comment or line on the same page says it the same way, or they would no longer be on one page.
 */
export function pageNames(frames: FrameModel[], plans: ReadonlyMap<string, Plan>): PageName {
  const live = frames.filter((f) => plans.get(f.id)?.kind === 'live').map((f) => f.path);
  return (page) => (live.some((path) => samePage(path, page)) ? withoutSecretQuery(page) : publicPage(page));
}

/** Text typed in a field is the field's text for a `textarea`: no published element has it. */
const isTyped = (html: string) => /^<textarea\b/i.test(html);

/**
 * An element as the board has it: where it is, its tag and its classes, which is all that finding it again asks for,
 * and its text, which says which one it is, unless that is private. `hidden` is that the page said it is, as its
 * picture was taken: an element recorded before it was marked may have its name in its selector too.
 */
export function publishedElement<T extends ElementRef>(ref: T, name: PageName, hidden = false): T {
  const now = quietElement(ref);
  const secret = hidden || saysPrivate(now.html);
  const was = ref.html.includes('data-canvas-masked');
  return {
    ...now,
    page: name(ref.page),
    selector: secret && !was ? (/^<([a-z][\w-]*)/i.exec(ref.html)?.[1]?.toLowerCase() ?? '*') : ref.selector,
    text: secret || isTyped(ref.html) || isMasked(now.text) ? '' : now.text,
    html: hidden ? openingTag(now.html).replace(/ class="[^"]*"/, '') : openingTag(now.html),
  };
}

export type Hidden = ReadonlySet<string>;

/** The threads and line ends whose element a picture found to be private, by the names `captureJobs` looks for them by. */
export const hiddenIn = (shots: ReadonlyMap<string, CaptureResult>): Hidden =>
  new Set([...shots.values()].flatMap((shot) => (shot.ok ? shot.hidden : [])));

export function publishedThread(thread: Thread, name: PageName, hidden: Hidden): Thread {
  const { anchor } = thread;
  if (anchor.kind === 'element') return { ...thread, anchor: publishedElement(anchor, name, hidden.has(thread.id)) };
  return anchor.kind === 'screen' ? { ...thread, anchor: { ...anchor, page: name(anchor.page) } } : thread;
}

function publishedLine(line: Connector, name: PageName, hidden: Hidden): Connector {
  const end = (which: 'from' | 'to'): ConnectorEnd => {
    const at = line[which];
    if (!('element' in at) || !at.element) return at;
    return { ...at, element: publishedElement(at.element, name, hidden.has(endKey(line.id, which))) };
  };
  return { ...line, from: end('from'), to: end('to') };
}

export const publishedBoard = (board: Board, name: PageName, hidden: Hidden): Board => ({
  ...board,
  frames: board.frames.map((f) => ({ ...f, path: name(f.path) })),
  connectors: board.connectors.map((c) => publishedLine(c, name, hidden)),
});

/** What was left out of the addresses, elements and drafts, for the person publishing. */
export interface LeftPrivate {
  /** Addresses whose query was given something. */
  addresses: number;
  /** Comments and line ends on something private. */
  elements: number;
  /** Marked parts of drafts, and of pictures. */
  inDrafts: number;
  covered: number;
}

const changedPages = (pages: string[], name: PageName) => new Set(pages.filter((p) => name(p) !== p)).size;

/** Counted from what goes in and what comes out, so it can't say more than was done. */
export function countPrivate(
  board: Board,
  threads: Thread[],
  name: PageName,
  shots: ReadonlyMap<string, CaptureResult>,
  inDrafts: number,
): LeftPrivate {
  const hidden = hiddenIn(shots);
  const refs = [
    ...threads.flatMap((t) => (t.anchor.kind === 'element' ? [{ ref: t.anchor, key: t.id }] : [])),
    ...board.connectors.flatMap((c) =>
      (['from', 'to'] as const).flatMap((which) => {
        const at = c[which];
        return 'element' in at && at.element ? [{ ref: at.element, key: endKey(c.id, which) }] : [];
      }),
    ),
  ];
  const pages = [
    ...board.frames.map((f) => f.path),
    ...refs.map((r) => r.ref.page),
    ...threads.flatMap((t) => (t.anchor.kind === 'screen' ? [t.anchor.page] : [])),
  ];
  return {
    addresses: changedPages(pages, name),
    elements: refs.filter(({ ref, key }) => hidden.has(key) || saysPrivate(ref.html)).length,
    inDrafts,
    covered: [...shots.values()].reduce((sum, s) => sum + (s.ok ? s.covered : 0), 0),
  };
}

/** What was left out as private, a line for each kind; empty where nothing was. */
export function describePrivate(left: LeftPrivate): string {
  const lines = [
    left.covered && `${plural(left.covered, 'part')} of pictures covered in grey`,
    left.inDrafts && `${plural(left.inDrafts, 'part')} of drafts written as blocks`,
    left.elements && `${plural(left.elements, 'comment or line end', 'comments and line ends')} on them with no text`,
    left.addresses && `${plural(left.addresses, 'page address', 'page addresses')} without the values in the query`,
  ].filter(Boolean);
  return lines.length ? `\nLeft out as private:\n${lines.map((l) => `  ${l}`).join('\n')}\n` : '';
}
