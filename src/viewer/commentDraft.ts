// A comment started on a published board: where it's anchored, made as the canvas makes one (shell/pins.ts), and the
// link that takes it to the project's GitHub issues, where `canvas issues` reads it back as a thread.

import type { CommentAnchor } from '../shared/comment.ts';
import { docPinSpot } from '../shared/docPins.ts';
import { type IssueComment, issueUrl } from '../shared/issueComment.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { type PublishedBoard, type ScreenSource, screenSize } from '../shared/published.ts';
import { type Doc, deviceOf, type FrameModel, frameLabel } from '../shell/board.ts';
import { elementName } from '../shell/names.ts';
import { clickedAnchor } from '../shell/pins.ts';
import { pictureScale, toPicture } from './pictureSpot.ts';
import { canvasPage } from './screenPage.ts';

export interface CommentDraft {
  anchor: CommentAnchor;
  /** Where it was left, in world px: where the popover points. */
  at: { x: number; y: number };
  /** The screen it's on; null on the canvas. */
  screen: string | null;
  /** The element's copyable name, for one on an element. */
  element?: string;
  /** The document's title, for one on a document. */
  document?: string;
  /** Its card, which keeps its id when the file is renamed. */
  card?: string;
}

/**
 * A comment at `x`/`y` in a screen's px: on `element` when the screen's inspector found one there, else on the screen
 * itself. `page` is the page the screen shows now, as the canvas names it.
 */
export function draftOnScreen(
  frame: FrameModel,
  source: ScreenSource | undefined,
  page: string,
  at: { x: number; y: number },
  element: ElementSnapshot | null,
): CommentDraft {
  const where = { x: frame.x + at.x, y: frame.y + at.y };
  const anchor = clickedAnchor({ ...frame, path: page }, screenSize(frame), at.x, at.y, element);
  if (!element || anchor.kind !== 'element') return { anchor, at: where, screen: frame.id };
  const elementPage = canvasPage(frame, source, element.page);
  const name = elementName(element.text, element.tag, element.classes, elementPage, deviceOf(frame).name);
  return { anchor: { ...anchor, page: elementPage }, at: where, screen: frame.id, element: name };
}

/**
 * A comment at `at` (the screen's px) on a saved picture: on `element` when the picture's file of elements has one
 * there, else on the screen. An element's box is in the picture's px, so the offset inside it is worked out there.
 */
export function draftOnPicture(
  frame: FrameModel,
  source: Extract<ScreenSource, { kind: 'image' }>,
  at: { x: number; y: number },
  element: ElementSnapshot | null,
): CommentDraft {
  const spot = element ? toPicture(at, pictureScale(screenSize(frame), source)) : at;
  return { ...draftOnScreen(frame, source, frame.path, spot, element), at: { x: frame.x + at.x, y: frame.y + at.y } };
}

/** A comment on a spot on the canvas, in world px. */
export const draftOnCanvas = (at: { x: number; y: number }): CommentDraft => {
  const spot = { x: Math.round(at.x), y: Math.round(at.y) };
  return { anchor: { kind: 'canvas', ...spot }, at: spot, screen: null };
};

/** A comment on a whole document, pointing at where its next pin goes on this card, as on the canvas. */
export function draftOnDoc(
  published: PublishedBoard,
  card: Pick<Doc, 'id' | 'slug' | 'x' | 'y' | 'width'>,
): CommentDraft {
  const { slug } = card;
  const on = published.threads.filter((t) => t.anchor.kind === 'doc' && t.anchor.slug === slug);
  const document = published.docs[slug]?.title ?? slug;
  return { anchor: { kind: 'doc', slug }, at: docPinSpot(card, on.length), screen: null, document, card: card.id };
}

/** The board's own address, to put in the issue: the page without its #hash. */
export const boardAddress = (href: string): string => href.split('#')[0];

/** What the issue says about where the comment was left. */
export function issueCommentOf(draft: CommentDraft, frame: FrameModel | undefined, board: string): IssueComment {
  return {
    anchor: draft.anchor,
    screen: frame ? frameLabel(frame) : 'The canvas',
    ...(frame && { breakpoint: deviceOf(frame).name }),
    ...(draft.element && { element: draft.element }),
    ...(draft.document && { document: draft.document }),
    ...(draft.card && { card: draft.card }),
    board,
  };
}

/** The address of GitHub's new-issue form for this comment. */
export const issueLink = (repository: string, draft: CommentDraft, frame: FrameModel | undefined, board: string) =>
  issueUrl(repository, issueCommentOf(draft, frame, board));

/** The new-issue form for a comment started from an open document; none where the board takes no comments. */
export function docCommentLink(published: PublishedBoard, card: Doc): string | undefined {
  if (!published.issues) return undefined;
  return issueLink(published.issues, draftOnDoc(published, card), undefined, boardAddress(location.href));
}
