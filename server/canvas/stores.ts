import { mentionsClaude } from '../../src/shared/mentions.ts';
import { ActivityLog, CANVAS } from '../activity.ts';
import { BoardFile } from '../board.ts';
import { APPLY_EDITS, answerThread } from '../claude/prompt.ts';
import type { ClaudeRuns } from '../claude/runs.ts';
import { CommentStore } from '../comments.ts';
import { EditStore, threadVerified } from '../edits.ts';
import type { EventStream } from '../events.ts';

/** Where work people hand to Claude from the board goes, for it to start on. */
type HandOver = Pick<ClaudeRuns, 'ask'>;

/** Comment threads, in .canvas/comments.json: shared through git, so a pull shows up while running. */
async function openComments(root: string, events: EventStream, activity: ActivityLog, claude: HandOver) {
  const comments = new CommentStore(
    root,
    (threads, rev) => events.send('comments', { threads, rev }),
    (event, thread, who, body) => {
      activity.recordThread(event, thread, who, body);
      // Being asked, not everything that happens to a thread that's waiting: deleting one isn't a request.
      if (who.kind === 'person' && (event === 'asked' || (body && mentionsClaude(body)))) {
        claude.ask(answerThread(thread), `thread:${thread.id}`);
      }
    },
  );
  await comments.load();
  return comments;
}

/** A thread's request is done once every edit it became is verified: the canvas resolves it. */
function resolveIfVerified(id: string, edits: EditStore, comments: CommentStore) {
  if (!threadVerified(edits.list(), id)) return;
  const thread = comments.get(id);
  if (thread && !thread.resolved) comments.setResolved(thread.id, true, CANVAS).catch(() => {});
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
      if (event === 'sent' && who.kind === 'person') claude.ask(APPLY_EDITS, 'edits');
      if (event === 'verified' && edit.thread) resolveIfVerified(edit.thread, edits, comments);
    },
  );
  await edits.load();
  return edits;
}

/** The project's edits, comments and activity, in its `.canvas/` folder, with changes going out over `events`. */
export async function openStores(root: string, events: EventStream, claude: HandOver) {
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
