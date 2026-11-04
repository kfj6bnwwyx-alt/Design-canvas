import { ActivityLog } from '../activity.ts';
import { BoardFile } from '../board.ts';
import type { ClaudeRuns } from '../claude/runs.ts';
import { CommentStore } from '../comments.ts';
import { EditStore } from '../edits.ts';
import type { EventStream } from '../events.ts';
import { type HandOver, handOverEdits, handOverThread, releaseThread, resolveIfVerified } from './handover.ts';

type Runs = HandOver & Pick<ClaudeRuns, 'onRequestEnded'>;

/** Comment threads, in .canvas/comments.json: shared through git, so a pull shows up while running. */
async function openComments(root: string, events: EventStream, activity: ActivityLog, claude: Runs) {
  const comments = new CommentStore(
    root,
    (threads, rev) => events.send('comments', { threads, rev }),
    (event, thread, who, body) => {
      activity.recordThread(event, thread, who, body);
      handOverThread(claude, event, thread, who, body);
    },
  );
  claude.onRequestEnded((key) => releaseThread(key, comments));
  await comments.load();
  return comments;
}

async function openEdits(
  root: string,
  events: EventStream,
  activity: ActivityLog,
  comments: CommentStore,
  claude: HandOver,
) {
  const edits: EditStore = new EditStore(
    root,
    (list) => events.send('edits', list),
    (event, edit, who, detail) => {
      activity.record(event, edit, who, detail);
      if (event === 'verified' && edit.thread) resolveIfVerified(edit.thread, edits, comments);
    },
    (who) => handOverEdits(claude, who),
  );
  await edits.load();
  return edits;
}

/** The project's edits, comments and activity, in its `.canvas/` folder, with changes going out over `events`. */
export async function openStores(root: string, events: EventStream, claude: Runs) {
  // Who did what: you (by your git name), Claude (over MCP) or the canvas (verification).
  const activity = new ActivityLog(root, (e) => events.send('activity', e));
  await activity.load();
  const comments = await openComments(root, events, activity, claude);
  const edits = await openEdits(root, events, activity, comments, claude);
  // The board itself, in .canvas/board.json: the same for every browser, and shared through git like comments.
  const savedBoard = new BoardFile(root);
  await savedBoard.load();
  return { activity, edits, comments, savedBoard, stopWatching: comments.watch() };
}

export type Stores = Awaited<ReturnType<typeof openStores>>;
