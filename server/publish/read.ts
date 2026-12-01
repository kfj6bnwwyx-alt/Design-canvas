import type { Thread } from '../../src/shared/comment.ts';
import { draftSlug } from '../../src/shared/drafts.ts';
import type { Board } from '../../src/shell/board.ts';
import { parseBoard } from '../../src/shell/boardParse.ts';
import { parseComments } from '../comments/format.ts';
import { DraftFiles } from '../drafts.ts';
import { canvasFile, OwnFileTooLarge, readOwnFile } from '../ownFile.ts';
import type { DraftRead } from './sources.ts';

/** What a project has to publish. */
export interface ProjectBoard {
  board: Board;
  threads: Thread[];
  /** The drafts its screens show, by slug. */
  drafts: Map<string, DraftRead>;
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

/** The project's saved board, its comments and its screens' drafts; a string saying why when there's no board. */
export async function readProject(root: string): Promise<ProjectBoard | string> {
  const text = await readOwnFile(root, canvasFile(root, 'board.json'));
  if (text === null) return `There's no saved board in ${canvasFile(root, 'board.json')}. Open the canvas on it first.`;
  const board = parseBoard(parseJson(text));
  if (!board) return `${canvasFile(root, 'board.json')} has no board the canvas can read.`;
  const notices: string[] = [];
  const threads = await readThreads(root, notices);
  return { board, threads, drafts: await readDrafts(root, board), notices };
}
