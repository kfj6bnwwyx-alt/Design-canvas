import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { Actor } from '../../src/shared/activity.ts';
import type { AgentStatus } from '../../src/shared/agentStatus.ts';
import { awaitingClaude } from '../../src/shared/comment.ts';
import type { Edit } from '../../src/shared/edit.ts';
import type { CommentStore } from '../comments.ts';
import { type EditPictures, pictureUri } from '../editPictures.ts';
import type { EditStore } from '../edits.ts';
import { threadForClaude } from './commentTools.ts';
import { COMMENTS_NOTE, EDITS_NOTE } from './instructions.ts';
import { error, text } from './replies.ts';

/** What `get_pending_edits` returns for one edit: the payload without its status bookkeeping. */
function forClaude(e: Edit, pictures?: Pick<EditPictures, 'has'>) {
  const { status: _s, reason: _r, note: _n, ...rest } = e;
  // The picture is read by reference, so a long list of edits stays short.
  return pictures?.has(e.id) ? { ...rest, picture: pictureUri(e.id) } : rest;
}

/** get_pending_edits, mark_applied and mark_failed. */
export function registerEditTools(
  server: McpServer,
  store: EditStore,
  comments: CommentStore | undefined,
  setStatus: (status: AgentStatus | null) => void,
  who: () => Actor,
  pictures?: Pick<EditPictures, 'has'>,
) {
  registerGetPendingEdits(server, store, comments, pictures);
  registerMarkApplied(server, store, setStatus, who);
  registerMarkFailed(server, store, who);
}

function registerGetPendingEdits(
  server: McpServer,
  store: EditStore,
  comments: CommentStore | undefined,
  pictures?: Pick<EditPictures, 'has'>,
) {
  server.registerTool(
    'get_pending_edits',
    {
      title: 'Get pending canvas edits',
      description:
        'The visual edits the user sent from the canvas that are waiting to be applied to source, with the element ' +
        'each one targets and its changes (from → to), or, for an edit with a token instead of an element, the design ' +
        'token whose declaration is to change and the files that declare it, plus the comment threads the user asked you about that ' +
        'are waiting for an answer. Empty when nothing is waiting.',
      annotations: { readOnlyHint: true },
    },
    async () => {
      const waiting = comments
        ? comments
            .list()
            .filter(awaitingClaude)
            .map((t) => threadForClaude(t, comments))
        : [];
      const edits = store.pending().map((e) => forClaude(e, pictures));
      return text({
        edits,
        ...(edits.length && { editsNote: EDITS_NOTE }),
        comments: waiting,
        ...(waiting.length && { commentsNote: COMMENTS_NOTE }),
      });
    },
  );
}

function registerMarkApplied(
  server: McpServer,
  store: EditStore,
  setStatus: (status: AgentStatus | null) => void,
  who: () => Actor,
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
      const e = store.get(id);
      if (!e) return error(`No edit with id ${id}. Call get_pending_edits for the current list.`);
      if (e.status !== 'pending')
        return error(`Edit ${id} is ${e.status}, not pending; it may have been resent or withdrawn.`);
      const result = store.setStatus(id, 'applied', note, who());
      if (typeof result === 'string') return error(result);
      setStatus({ text: 'Applied an edit', ...(e.element && { page: e.element.page }) });
      return text({ id, status: result.status });
    },
  );
}

function registerMarkFailed(server: McpServer, store: EditStore, who: () => Actor) {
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
      const e = store.get(id);
      if (!e) return error(`No edit with id ${id}. Call get_pending_edits for the current list.`);
      if (e.status !== 'pending')
        return error(`Edit ${id} is ${e.status}, not pending; it may have been resent or withdrawn.`);
      const result = store.setStatus(id, 'failed', reason, who());
      return typeof result === 'string' ? error(result) : text({ id, status: result.status });
    },
  );
}
