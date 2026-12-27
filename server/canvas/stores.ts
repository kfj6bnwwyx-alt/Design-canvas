import { ActivityLog, CANVAS } from '../activity.ts';
import { BoardFile } from '../board.ts';
import type { ClaudeRuns } from '../claude/runs.ts';
import { isHiddenThread } from '../comments/forClaude.ts';
import { CommentStore } from '../comments.ts';
import { DocFiles, docCardSlugs, withDocCardsRenamed } from '../documents.ts';
import { EditPictures } from '../editPictures.ts';
import { EditStore } from '../edits.ts';
import { EditTakes } from '../editTakes.ts';
import type { EventStream } from '../events.ts';
import { FitsFile } from '../fitsFile.ts';
import { HiddenCopies } from '../hiddenCopies.ts';
import { SaveChain } from '../saveChain.ts';
import { TrackedEditsFile } from '../trackedEdits.ts';
import { type HandOver, handOverEdits, handOverThread, releaseThread, resolveIfVerified } from './handover.ts';
import { claimThread, freeThread, threadHolds } from './threadTakes.ts';

/** `say`, once after the changes of this turn are all in. */
function soon(say: () => void): () => void {
  let waiting = false;
  return () => {
    if (waiting) return;
    waiting = true;
    queueMicrotask(() => {
      waiting = false;
      say();
    });
  };
}

type Runs = HandOver &
  Pick<ClaudeRuns, 'onEditsWaiting' | 'onRequestStarting' | 'onRequestEnded' | 'onRunEnded' | 'agentName'>;

/** Comment threads, in .canvas/comments.json: shared through git, so a pull shows up while running. */
async function openComments(
  root: string,
  events: EventStream,
  activity: ActivityLog,
  claude: Runs,
  hidden: () => Set<string>,
  takes: EditTakes,
) {
  const comments = new CommentStore(
    root,
    (threads, rev) => events.send('comments', { threads, rev }),
    (event, thread, who, body, run) => {
      activity.recordThread(event, thread, who, body, claude.agentName());
      freeThread(takes, event, thread);
      // A thread on a document hidden from Claude is never handed to it, so it doesn't stay waiting either.
      if (isHiddenThread(thread, hidden())) releaseThread(`thread:${thread.id}`, comments);
      else handOverThread(claude, event, thread, who, body, run);
    },
  );
  claude.onRequestStarting((key, run) => claimThread(key, run, takes, (id) => comments.get(id)));
  claude.onRequestEnded((key, run) => releaseThread(key, comments, { takes, run }));
  await comments.load();
  return comments;
}

async function openEdits(
  root: string,
  events: EventStream,
  activity: ActivityLog,
  comments: CommentStore,
  claude: HandOver,
  pictures: EditPictures,
  takes: EditTakes,
) {
  const edits: EditStore = new EditStore(
    root,
    (list) => events.send('edits', list),
    (event, edit, who, detail) => {
      activity.record(event, edit, who, detail);
      // A picture of what the element looks like now goes with the send, taken after it; withdrawn, it goes too.
      if (event === 'sent') pictures.request(edit);
      if (event === 'withdrawn') pictures.drop(edit.id);
      if (event === 'verified' && edit.thread) resolveIfVerified(edit.thread, edits, comments);
    },
    (who, run) => handOverEdits(claude, who, edits.free(), run),
    takes,
  );
  await edits.load();
  return edits;
}

/** The project's edits, comments and activity, in its `.canvas/` folder, with changes going out over `events`. */
export async function openStores(root: string, events: EventStream, claude: Runs) {
  // Who did what: you (by your git name), Claude (over MCP) or the canvas (verification).
  const activity = new ActivityLog(root, (e) => events.send('activity', e));
  await activity.load();
  // The board itself, in .canvas/board.json: the same for every browser, and shared through git like comments.
  const savedBoard = new BoardFile(root);
  await savedBoard.load();
  // The saved board says which documents are kept from Claude, and a copy of one is kept until its own card does.
  const hiddenCopies = new HiddenCopies();
  const hidden = () => hiddenCopies.hiddenWith(savedBoard.get());
  // Who has which sent edit and asked thread.
  const takes = new EditTakes();
  const comments = await openComments(root, events, activity, claude, hidden, takes);
  const pictures = new EditPictures();
  const edits = await openEdits(root, events, activity, comments, claude, pictures, takes);
  // What a request to apply them is about, for whether it may start beside another.
  claude.onEditsWaiting(() => edits.free());
  // Every tab is told who has what, once for a burst of changes.
  const holds = () => ({ ...edits.holds(), ...threadHolds(takes, comments.list()) });
  takes.onChange(soon(() => events.send('edit-takes', holds())));
  // What a run took and didn't apply is free for whoever asks next.
  claude.onRunEnded((run) => edits.takes.releaseAll(run));
  // The edits made on the canvas, sent or not, in .canvas/tracked-edits.json: shared through git like the board.
  const trackedEdits = new TrackedEditsFile(root);
  await trackedEdits.load();
  // What each screen's page measured, in .canvas/fits.json: so a new browser, and a published board, have the heights.
  const fits = new FitsFile(root);
  await fits.load();
  // Documents, in .canvas/docs/: every change, by the board, by Claude or on disk, goes to every tab as names and times.
  // A rename moves the saved board's cards with the file, so a card marked Hide from AI hides it under its new name
  // from that moment, not once the tab's next save arrives. A save from a tab that hadn't heard of it can't move a card
  // back (`keepSavedDocSlugs`, in the board's route).
  const docs = new DocFiles(root, (stamps, omitted) => events.send('docs', { docs: stamps, omitted }), {
    cards: () => docCardSlugs(savedBoard.get()),
    renaming: (from, to) => {
      hiddenCopies.renamed(from, to);
      return Promise.all([
        savedBoard.amend((board) => withDocCardsRenamed(board, from, to)),
        comments.moveDoc(from, to, CANVAS),
      ]);
    },
  });
  // A file of the project's that couldn't be read, found while running, is told to every tab (`useKeptBoard`).
  savedBoard.onSaid((saying) => events.send(`board-${saying.kind}`, saying));
  trackedEdits.onSaid((saying) => events.send('edits-file', saying));
  // A pull or an edit of board.json by hand reaches every open tab, as comments do (`useOutsideBoard`).
  const watching = [
    comments.watch(),
    docs.watch(),
    savedBoard.watch((savedAt) => events.send('board-changed', { savedAt })),
    trackedEdits.watch((revision) => events.send('tracked-edits', { revision })),
  ];
  return {
    activity,
    edits,
    takeHolds: holds,
    pictures,
    comments,
    savedBoard,
    saves: new SaveChain(),
    trackedEdits,
    fits,
    docs,
    hiddenCopies,
    /** The documents kept from Claude, by slug. */
    hiddenDocs: hidden,
    stopWatching: () => {
      for (const stop of watching) stop();
    },
  };
}

export type Stores = Awaited<ReturnType<typeof openStores>>;
