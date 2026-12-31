import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { Actor } from '../../src/shared/activity.ts';
import type { AgentStatus } from '../../src/shared/agentStatus.ts';
import { awaitingClaude } from '../../src/shared/comment.ts';
import type { Edit } from '../../src/shared/edit.ts';
import { PRIVATE_NOTE } from '../../src/shared/privacy.ts';
import { takeThreads } from '../canvas/threadTakes.ts';
import type { ClaudeComments } from '../comments/forClaude.ts';
import { type EditPictures, pictureUri } from '../editPictures.ts';
import type { EditStore } from '../edits.ts';
import { isRunTaker, type Taker } from '../editTakes.ts';
import { isPrivate, quietEdit } from '../privateElement.ts';
import { threadForClaude } from './commentTools.ts';
import { COMMENTS_NOTE, EDITS_NOTE } from './instructions.ts';
import { error, text } from './replies.ts';

/** The pictures of edited elements, and why one has none where that is for what is private. */
export type SentPictures = Pick<EditPictures, 'has'> & Partial<Pick<EditPictures, 'why'>>;

/** What `get_pending_edits` returns for one edit: the payload without its status bookkeeping. */
function forClaude(e: Edit, leaveOut: readonly string[], pictures?: SentPictures) {
  const { status: _s, reason: _r, note: _n, ...rest } = quietEdit(e, leaveOut);
  // The picture is read by reference, so a long list of edits stays short.
  if (pictures?.has(e.id)) return { ...rest, picture: pictureUri(e.id) };
  const why = pictures?.why?.(e.id);
  return why ? { ...rest, noPicture: why } : rest;
}

/** What the project leaves out of what Claude is given of a page (`.canvas/private.json`), as it stands. */
export type LeaveOut = () => readonly string[];
export const NOTHING: LeaveOut = () => [];

/** get_pending_edits, mark_applied and mark_failed. */
export function registerEditTools(
  server: McpServer,
  store: EditStore,
  comments: ClaudeComments | undefined,
  setStatus: (status: AgentStatus | null) => void,
  who: () => Actor,
  {
    pictures,
    taker = OUTSIDE,
    leaveOut = NOTHING,
  }: { pictures?: SentPictures; taker?: Taker; leaveOut?: LeaveOut } = {},
) {
  registerGetPendingEdits(server, store, comments, taker, leaveOut, pictures);
  registerMarkApplied(server, store, setStatus, who, taker);
  registerMarkFailed(server, store, who, taker);
}

/** A client that has no name of its own to be told apart by. */
export const OUTSIDE: Taker = { id: 'outside', name: 'a connected session' };

const TAKEN_NOTE =
  'These edits are being applied by someone else: leave their source alone and mark nothing for them. ' +
  'If they never get applied, the person can press Send again in the canvas. If you reconnected and one was yours ' +
  'before, call get_pending_edits again with `holder` set to the code it gave you.';

const TAKEN_COMMENTS_NOTE =
  'These comment threads are being answered by someone else: leave them alone and change nothing for them.';

/** Whether a session has something to say it had, should it reconnect. A run and a nameless client have no code. */
const holds = (taker: Taker, count: number) => count > 0 && !isRunTaker(taker.id) && taker.id !== OUTSIDE.id;

/** The waiting edits that are now this asker's to apply, and those someone else has. */
function takeFrom(store: EditStore, taker: Taker) {
  store.takes.heard(taker);
  const mine: Edit[] = [];
  const taken: { id: string; by: string; since: string }[] = [];
  for (const e of store.pending()) {
    const held = store.takes.take(e.id, taker);
    if (held) taken.push({ id: e.id, by: held.by.name, since: new Date(held.since).toISOString() });
    else mine.push(e);
  }
  return { mine, taken };
}

/** The edit to report on, or why this asker can't: unknown, no longer waiting, or someone else's. */
function toReport(store: EditStore, id: string, taker: Taker): Edit | string {
  const e = store.get(id);
  if (!e) return `No edit with id ${id}. Call get_pending_edits for the current list.`;
  if (e.status !== 'pending') return `Edit ${id} is ${e.status}, not pending; it may have been resent or withdrawn.`;
  const held = store.takes.heldFrom(id, taker);
  if (held)
    return `Edit ${id} is being applied by ${held.by.name}: don't apply it too, and tell the person if you did. If that was you before reconnecting, call get_pending_edits with your \`holder\` first.`;
  store.takes.heard(taker);
  return e;
}

function registerGetPendingEdits(
  server: McpServer,
  store: EditStore,
  comments: ClaudeComments | undefined,
  taker: Taker,
  leaveOut: LeaveOut,
  pictures?: SentPictures,
) {
  server.registerTool(
    'get_pending_edits',
    {
      title: 'Get pending canvas edits',
      description:
        'The visual edits the user sent from the canvas that are waiting to be applied to source, with the element ' +
        'each one targets and its changes (from → to), or, for an edit with a token instead of an element, the design ' +
        'token whose declaration is to change and the files that declare it, plus the comment threads the user asked you about that ' +
        'are waiting for an answer. Empty when nothing is waiting. An edit or thread is handed to whoever asks for it ' +
        'first; those someone else has are listed under `taken` and `takenComments`, not to be applied or answered.',
      inputSchema: {
        holder: z
          .string()
          .max(64)
          .optional()
          .describe(
            'The `holder` an earlier call gave you, if you reconnected since: what you took then is yours again.',
          ),
      },
      // Asking does take the edits, but it changes nothing of the person's: a client needn't ask them first.
      annotations: { readOnlyHint: true },
    },
    async ({ holder }) => {
      if (holder) store.takes.resume(holder, taker);
      const threads = takeThreads(store.takes, comments?.list().filter(awaitingClaude) ?? [], taker);
      const waiting = comments ? threads.mine.map((t) => threadForClaude(t, comments)) : [];
      const { mine, taken } = takeFrom(store, taker);
      const edits = mine.map((e) => forClaude(e, leaveOut(), pictures));
      return text({
        edits,
        ...(edits.length && { editsNote: EDITS_NOTE }),
        ...((edits.some((e) => isPrivate(e.element)) || waiting.some((t) => t.private)) && {
          privateNote: PRIVATE_NOTE,
        }),
        ...(holds(taker, edits.length + waiting.length) && { holder: taker.id }),
        ...(taken.length && { taken, takenNote: TAKEN_NOTE }),
        comments: waiting,
        ...(waiting.length && { commentsNote: COMMENTS_NOTE }),
        ...(threads.taken.length && { takenComments: threads.taken, takenCommentsNote: TAKEN_COMMENTS_NOTE }),
      });
    },
  );
}

function registerMarkApplied(
  server: McpServer,
  store: EditStore,
  setStatus: (status: AgentStatus | null) => void,
  who: () => Actor,
  taker: Taker,
) {
  server.registerTool(
    'mark_applied',
    {
      title: 'Mark a canvas edit applied',
      description:
        'Report that you changed the source for one edit. The canvas then re-measures the element in the running app ' +
        'and marks it verified, or failed with the difference.',
      inputSchema: {
        id: z.string().describe('The edit id, e.g. "e_03".'),
        note: z
          .string()
          .max(2000)
          .optional()
          .describe('What you changed, with file:line, e.g. "src/Card.tsx:12 py-3 → pt-4 pb-3".'),
      },
    },
    async ({ id, note }) => {
      const e = toReport(store, id, taker);
      if (typeof e === 'string') return error(e);
      const result = store.setStatus(id, 'applied', note, who());
      if (typeof result === 'string') return error(result);
      setStatus({ text: 'Applied an edit', ...(e.element && { page: e.element.page }) });
      return text({ id, status: result.status });
    },
  );
}

function registerMarkFailed(server: McpServer, store: EditStore, who: () => Actor, taker: Taker) {
  server.registerTool(
    'mark_failed',
    {
      title: 'Mark a canvas edit failed',
      description:
        "Report that you couldn't apply one edit (element not found, class built at runtime, ambiguous target). " +
        'The user sees the reason in the canvas.',
      inputSchema: {
        id: z.string().describe('The edit id, e.g. "e_03".'),
        reason: z.string().min(1).max(2000).describe('Why, in a sentence the user can act on.'),
      },
    },
    async ({ id, reason }) => {
      const e = toReport(store, id, taker);
      if (typeof e === 'string') return error(e);
      const result = store.setStatus(id, 'failed', reason, who());
      return typeof result === 'string' ? error(result) : text({ id, status: result.status });
    },
  );
}
