// The published board and the files that are the board's own, from the plan for each screen and the pictures taken.

import type { Board, FrameModel } from '../../src/model/board.ts';
import { BOARD_VERSION } from '../../src/model/boardParse.ts';
import { MAX_ENDS, type PublishedBoard, screenSize } from '../../src/model/publishedBoard.ts';
import type { Thread } from '../../src/shared/comment.ts';
import { docTitle, parseDoc, withoutOtherFrontmatter } from '../../src/shared/docs.ts';
import { packMap } from '../../src/shared/elementMap.ts';
import type { ElementSnapshot } from '../../src/shared/protocol.ts';
import { PUBLISHED_FILE, PUBLISHED_VERSION, type PublishedDoc, type ScreenSource } from '../../src/shared/published.ts';
import type { CaptureResult } from './capture.ts';
import { publishedDraft } from './draftPage.ts';
import type { DocImages } from './images.ts';
import { publishedEnds } from './lineEnds.ts';
import { type FoundElements, publishedPins } from './pins.ts';
import { noPicture, type Plan } from './sources.ts';

/** As long as the board lets a reason be. */
const MAX_WHY = 500;
const MAX_TITLE = 200;
/** As many pins as the board reads back. */
const MAX_PINS = 5000;

const none = (why: string): ScreenSource => ({
  kind: 'none',
  why: why.length > MAX_WHY ? `${why.slice(0, MAX_WHY - 1)}…` : why,
});

const draftPath = (slug: string) => `drafts/${slug}.html`;
const shotPath = (screen: string) => `shots/${screen}.png`;
/** What was on the picture, beside it. */
const elementsPath = (screen: string) => `shots/${screen}.json`;

const elementMapText = (elements: ElementSnapshot[], omitted?: number): string =>
  JSON.stringify(packMap(elements, omitted));

/**
 * On a variant's screen. Its edits are previews in the canvas, never published, so it shows the page it was made from;
 * the board keeps it, under its name, and says so rather than pass the page off as the variant.
 */
export const VARIANT_NOTE =
  'Shows the page without this variant’s edits: they’re previews in the canvas, not published.';

function shownFor(frame: FrameModel, plan: Plan, shot: CaptureResult | undefined): ScreenSource {
  if (plan.kind === 'draft') return { kind: 'draft', file: draftPath(plan.slug) };
  if (plan.kind === 'live') return { kind: 'live', url: plan.url };
  if (plan.kind === 'none') return none(plan.why);
  if (!shot?.ok) return none(noPicture(plan, shot?.why ?? 'it wasn’t tried'));
  const elements = shot.elements?.length ? { elements: elementsPath(frame.id) } : {};
  return { kind: 'image', file: shotPath(frame.id), capturedAt: shot.capturedAt, ...screenSize(frame), ...elements };
}

/** What a screen shows on the published board, now its picture, if it needed one, has been taken. */
function sourceFor(frame: FrameModel, plan: Plan, shot: CaptureResult | undefined): ScreenSource {
  const source = shownFor(frame, plan, shot);
  return frame.variant ? { ...source, note: VARIANT_NOTE } : source;
}

/** A title the board can carry. */
export function boardTitle(title: string): string {
  const trimmed = title.trim().slice(0, MAX_TITLE).trim();
  return trimmed || 'Board';
}

export interface Published {
  board: PublishedBoard;
  /** The board's own files, by path in the folder: its data, drafts and pictures. */
  files: Map<string, string | Uint8Array>;
}

export interface AssembleInput {
  title: string;
  publishedAt: string;
  board: Board;
  threads: Thread[];
  plans: Map<string, Plan>;
  shots: Map<string, CaptureResult>;
  /** The text of the cards' documents, by slug, as `readProject` read them. */
  docs?: Map<string, string>;
  /** The project's images those documents show, as `readDocImages` read them. */
  images?: DocImages;
  /** The app's files the drafts link, copied beside the board (`copyAppForDrafts`), by path in the folder. */
  appFiles?: Map<string, Uint8Array>;
  issues?: string;
}

/** The documents the board's cards show: a document with no card isn't published, even if it was handed in. */
export function publishedDocs(board: Board, texts: Map<string, string>): Record<string, PublishedDoc> {
  const docs: Record<string, PublishedDoc> = {};
  for (const { slug } of board.docs ?? []) {
    const text = texts.get(slug);
    if (text !== undefined)
      docs[slug] = { title: docTitle(slug, text), about: parseDoc(text).about, text: withoutOtherFrontmatter(text) };
  }
  return docs;
}

const foundIn = (shots: Map<string, CaptureResult>): FoundElements =>
  Object.fromEntries([...shots].flatMap(([screen, shot]) => (shot.ok ? [[screen, shot.found]] : [])));

function boardFiles(input: AssembleInput, sources: Record<string, ScreenSource>): Map<string, string | Uint8Array> {
  const files = new Map<string, string | Uint8Array>();
  for (const [screen, plan] of input.plans) {
    if (plan.kind === 'draft') files.set(draftPath(plan.slug), publishedDraft(plan.html));
    const shot = input.shots.get(screen);
    const source = sources[screen];
    if (source?.kind !== 'image' || !shot?.ok) continue;
    files.set(shotPath(screen), shot.png);
    if (source.elements && shot.elements) files.set(source.elements, elementMapText(shot.elements, shot.omitted));
  }
  return files;
}

/** The board's file. Its board carries the version `parseBoard` needs to read it back, which `Board` leaves out. */
const publishedText = (published: PublishedBoard): string =>
  `${JSON.stringify({ ...published, board: { version: BOARD_VERSION, ...published.board } }, null, 2)}\n`;

/** The published board, and its files beside the viewer. */
export function assemble(input: AssembleInput): Published {
  const { board, threads, plans, shots } = input;
  const sources = Object.fromEntries(
    board.frames.map((f) => [f.id, sourceFor(f, plans.get(f.id) ?? { kind: 'none', why: '' }, shots.get(f.id))]),
  );
  const published: PublishedBoard = {
    version: PUBLISHED_VERSION,
    title: boardTitle(input.title),
    publishedAt: input.publishedAt,
    board,
    sources,
    // Asking Claude is something a running canvas does, and the file is public.
    threads: threads.map(({ askedClaude: _, ...thread }) => thread),
    pins: publishedPins(threads, board.frames, sources, foundIn(shots)).slice(0, MAX_PINS),
    ends: publishedEnds(board, sources, foundIn(shots)).slice(0, MAX_ENDS),
    docs: publishedDocs(board, input.docs ?? new Map()),
    images: input.images?.map ?? {},
    ...(input.issues && { issues: input.issues }),
  };
  const files = boardFiles(input, sources);
  for (const [rel, bytes] of input.images?.files ?? []) files.set(rel, bytes);
  for (const [rel, bytes] of input.appFiles ?? []) files.set(rel, bytes);
  files.set(PUBLISHED_FILE, publishedText(published));
  return { board: published, files };
}
