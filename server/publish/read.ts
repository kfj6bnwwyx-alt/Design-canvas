import path from 'node:path';
import type { Board } from '../../src/model/board.ts';
import { parseBoard } from '../../src/model/boardParse.ts';
import type { Fits } from '../../src/model/fit.ts';
import { MAX_FITS_BYTES, parseSavedFits } from '../../src/model/fitsParse.ts';
import type { Thread } from '../../src/shared/comment.ts';
import { docFile, MAX_DOC } from '../../src/shared/docs.ts';
import { draftSlug } from '../../src/shared/drafts.ts';
import { nothingTaken } from '../../src/shared/privateSelectors.ts';
import { MAX_PUBLISHED_DOCS_TEXT } from '../../src/shared/published.ts';
import { parseComments } from '../comments/format.ts';
import { DraftFiles } from '../drafts.ts';
import { canvasFile, isFileError, OwnFileTooLarge, readOwnFile } from '../ownFile.ts';
import { readPrivateSetting } from '../privateSetting.ts';
import { withFittedHeights } from './fitted.ts';
import type { DraftRead } from './sources.ts';

/** What a project has to publish. */
export interface ProjectBoard {
  board: Board;
  threads: Thread[];
  /** The drafts its screens show, by slug. */
  drafts: Map<string, DraftRead>;
  /** The text of each document with a card on the board, by slug; those that couldn't be read are left out. */
  docs: Map<string, string>;
  /** What the project leaves out of every copy of a page (`.canvas/private.json`). */
  leaveOut: string[];
  /** Things the person should know, such as comments that couldn't be read. */
  notices: string[];
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function readThreads(root: string, notices: string[]): Promise<Thread[]> {
  const text = await readOwnFile(root, canvasFile(root, 'comments.json'));
  if (text === null) return [];
  const threads = parseComments(text);
  if (!threads) notices.push('.canvas/comments.json couldn’t be read, so no comments are published.');
  return threads ?? [];
}

async function readDraft(drafts: DraftFiles, slug: string): Promise<DraftRead> {
  try {
    const html = await drafts.read(slug);
    return html === null ? { why: `Its draft, .canvas/drafts/${slug}.html, is gone.` } : { html };
  } catch (err) {
    if (err instanceof OwnFileTooLarge) return { why: `Its draft, .canvas/drafts/${slug}.html, is too large to copy.` };
    throw err;
  }
}

async function readDrafts(root: string, board: Board): Promise<Map<string, DraftRead>> {
  const files = new DraftFiles(root);
  const slugs = [...new Set(board.frames.map((f) => draftSlug(f.path)).filter((s): s is string => !!s))];
  return new Map(await Promise.all(slugs.map(async (s) => [s, await readDraft(files, s)] as const)));
}

/** A character can take four bytes, so the file's size can only be checked against this; its text is checked after. */
const MAX_DOC_BYTES = MAX_DOC * 4;

/** A document's text, or why it can't be published. Read as a draft is: no link is followed, in the folder or to it. */
async function readDoc(root: string, slug: string): Promise<{ text: string } | { why: string }> {
  const name = docFile(slug);
  try {
    const text = await readOwnFile(root, path.join(root, name), MAX_DOC_BYTES);
    if (text === null) return { why: `${name} isn’t there (or is a link, which isn’t followed), so its card says so.` };
    return text.length > MAX_DOC ? { why: `${name} is too long to publish.` } : { text };
  } catch (err) {
    if (err instanceof OwnFileTooLarge) return { why: `${name} is too long to publish.` };
    if (isFileError(err)) return { why: `${name} couldn’t be read, so it isn’t published.` };
    throw err;
  }
}

/**
 * The documents the board has cards for, in the cards' order. Only these are published: a file in `.canvas/docs/`
 * with no card on the board stays private, so it's never even read. They stop at the total a published board carries.
 */
async function readDocs(root: string, board: Board, notices: string[]): Promise<Map<string, string>> {
  const docs = new Map<string, string>();
  let total = 0;
  for (const { slug } of board.docs ?? []) {
    const read = await readDoc(root, slug);
    if ('why' in read) notices.push(read.why);
    else if (total + read.text.length > MAX_PUBLISHED_DOCS_TEXT)
      notices.push(`${docFile(slug)} is left out: the board’s documents would be too long together.`);
    else {
      total += read.text.length;
      docs.set(slug, read.text);
    }
  }
  return docs;
}

/** What the screens' pages measured, from `.canvas/fits.json`; none when it's missing, too large or unreadable. */
async function readFits(root: string): Promise<Fits> {
  try {
    const text = await readOwnFile(root, canvasFile(root, 'fits.json'), MAX_FITS_BYTES);
    return text === null ? {} : parseSavedFits(parseJson(text));
  } catch (err) {
    if (err instanceof OwnFileTooLarge || isFileError(err)) return {};
    throw err;
  }
}

/**
 * A board nobody has changed isn't saved (opening the canvas alone leaves no `.canvas/`), so "open the canvas on it" is
 * not enough: someone following that advice has already done it.
 */
export const noBoard = (file: string) =>
  `There's no saved board in ${file}. Open the canvas on this project and change the board (move a screen, or add one), then run this again: a board nobody has changed isn't saved.`;

/** The project's saved board, its comments, its screens' drafts and its cards' documents; a string saying why when there's no board. */
export async function readProject(root: string): Promise<ProjectBoard | string> {
  const text = await readOwnFile(root, canvasFile(root, 'board.json'));
  if (text === null) return noBoard(canvasFile(root, 'board.json'));
  const board = parseBoard(parseJson(text));
  if (!board) return `${canvasFile(root, 'board.json')} has no board the canvas can read.`;
  const { selectors, problem } = await readPrivateSetting(root);
  if (problem) return nothingTaken(problem);
  const notices: string[] = [];
  const threads = await readThreads(root, notices);
  const docs = await readDocs(root, board, notices);
  return {
    board: withFittedHeights(board, await readFits(root)),
    threads,
    drafts: await readDrafts(root, board),
    docs,
    leaveOut: selectors,
    notices,
  };
}
