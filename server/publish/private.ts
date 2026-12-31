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
import { quietElement } from '../privateElement.ts';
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

const COMBINATOR = /(\s*>>>\s*|\s*>\s*|\s+)/;
const ownTag = (html: string): string => /^<([a-z][\w-]*)/i.exec(html)?.[1]?.toLowerCase() ?? '*';

/** A selector by tag and place alone, the last by the element's own tag: an id, a class or an attribute can be a name. */
export function placeOnly(selector: string, html: string): string {
  const parts = selector.replace(/\[(?:"[^"]*"|[^\]])*\]/g, '').split(COMBINATOR);
  return parts
    .map((part, i) => {
      if (i % 2) return part;
      const tag = /^[a-z][\w-]*/i.exec(part)?.[0] ?? (i === parts.length - 1 ? ownTag(html) : '*');
      return tag + (/:nth-of-type\(\d+\)/.exec(part)?.[0] ?? '');
    })
    .join('');
}

/**
 * An element as the board has it: where it is, its tag and its classes, which is all that finding it again asks for,
 * and its text, which says which one it is, unless that is private. `hidden` is that it is private, or may be: an
 * element recorded before it was marked may have its name in its selector too.
 */
export function publishedElement<T extends ElementRef>(ref: T, name: PageName, hidden = false): T {
  const now = quietElement(ref);
  const secret = hidden || saysPrivate(now.html);
  const was = /^<[^<>]*\sdata-canvas-masked[\s=>]/.test(ref.html);
  return {
    ...now,
    page: name(ref.page),
    selector: secret && !was ? placeOnly(ref.selector, ref.html) : ref.selector,
    text: secret || isTyped(ref.html) || isMasked(now.text) ? '' : now.text,
    html: hidden ? openingTag(now.html).replace(/ class="[^"]*"/, '') : openingTag(now.html),
  };
}

/** The threads and line ends whose element is private, or may be, by the names `captureJobs` looks for them by. */
export type Hidden = Pick<ReadonlySet<string>, 'has'>;

/**
 * Private is what a picture found to be. Where the project names anything itself, only a page can say what it names, so
 * then an element no picture found (its page is live, a draft or gone, or it isn't on it) may be too, and is taken as such.
 */
export function hiddenIn(shots: ReadonlyMap<string, CaptureResult>, named: readonly string[]): Hidden {
  const taken = [...shots.values()].flatMap((shot) => (shot.ok ? [shot] : []));
  const hidden = new Set(taken.flatMap((shot) => shot.hidden));
  const seen = new Set(taken.flatMap((shot) => Object.keys(shot.found).filter((key) => shot.found[key])));
  return { has: (key) => hidden.has(key) || (named.length > 0 && !seen.has(key)) };
}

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
  /** Fields of pictures drawn with nothing in them. */
  fields: number;
}

const changedPages = (pages: string[], name: PageName) => new Set(pages.filter((p) => name(p) !== p)).size;

/** Counted from what goes in and what comes out, so it can't say more than was done. */
export function countPrivate(
  board: Board,
  threads: Thread[],
  name: PageName,
  shots: ReadonlyMap<string, CaptureResult>,
  inDrafts: number,
  hidden: Hidden = hiddenIn(shots, []),
): LeftPrivate {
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
  const sum = (of: 'covered' | 'fields') => [...shots.values()].reduce((n, s) => n + (s.ok ? s[of] : 0), 0);
  return {
    addresses: changedPages(pages, name),
    elements: refs.filter(({ ref, key }) => hidden.has(key) || saysPrivate(ref.html)).length,
    inDrafts,
    covered: sum('covered'),
    fields: sum('fields'),
  };
}

/** What was left out as private, a line for each kind; empty where nothing was. */
export function describePrivate(left: LeftPrivate): string {
  const lines = [
    left.covered && `${plural(left.covered, 'part')} of pictures covered in grey`,
    left.fields &&
      `${plural(left.fields, 'field')} of pictures drawn with nothing in ${left.fields === 1 ? 'it' : 'them'}`,
    left.inDrafts && `${plural(left.inDrafts, 'part')} of drafts written as blocks`,
    left.elements &&
      `${plural(left.elements, 'comment or line end', 'comments and line ends')} on something private, or that may be, with no text`,
    left.addresses && `${plural(left.addresses, 'page address', 'page addresses')} without the values in the query`,
  ].filter(Boolean);
  return lines.length ? `\nLeft out as private:\n${lines.map((l) => `  ${l}`).join('\n')}\n` : '';
}
