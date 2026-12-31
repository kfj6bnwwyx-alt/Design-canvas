import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { Actor } from '../../src/shared/activity.ts';
import type { AgentStatus } from '../../src/shared/agentStatus.ts';
import { awaitingClaude, type CommentMessage, describeAnchor, type Thread } from '../../src/shared/comment.ts';
import { DEVICE_NAMES } from '../../src/shared/devices.ts';
import { samePage } from '../../src/shared/paths.ts';
import { PRIVATE_NOTE } from '../../src/shared/privacy.ts';
import { STYLE_PROPS } from '../../src/shared/protocol.ts';
import { MAX_SUGGESTED_CHANGES, type Suggestion } from '../../src/shared/suggestion.ts';
import { threadHeld } from '../canvas/threadTakes.ts';
import type { Refusable } from '../claudeOnCanvas.ts';
import type { ClaudeComments } from '../comments/forClaude.ts';
import type { EditTakes, Taker } from '../editTakes.ts';
import { isPrivate, quietElement } from '../privateElement.ts';
import { COMMENTS_NOTE } from './instructions.ts';
import { error, text } from './replies.ts';

/** Who wrote a message. It's only "you" if the canvas saw Claude write it: a file can say whatever it likes of itself. */
function whoSaid(m: CommentMessage, store: Pick<ClaudeComments, 'wroteHere'>): string {
  if (!store.wroteHere(m.id)) return `${m.author.name} (from the saved file)`;
  return m.author.kind === 'claude' ? 'you' : m.author.name;
}

/** A thread as Claude sees it: where it is, whether it waits for an answer, and who said what. */
export function threadForClaude(t: Thread, store: Pick<ClaudeComments, 'wroteHere'>) {
  const a = t.anchor.kind === 'element' ? quietElement(t.anchor) : t.anchor;
  const anchor =
    a.kind === 'element'
      ? { kind: a.kind, page: a.page, selector: a.selector, text: a.text, html: a.html }
      : a.kind === 'screen'
        ? { kind: a.kind, page: a.page }
        : a.kind === 'doc'
          ? { kind: a.kind, document: a.slug }
          : { kind: a.kind, x: a.x, y: a.y };
  return {
    id: t.id,
    where: describeAnchor(a),
    anchor,
    // What it is on was left out on purpose, being marked private.
    ...(a.kind === 'element' && isPrivate(a) && { private: true as const }),
    ...(t.breakpoint && { breakpoint: t.breakpoint }),
    resolved: t.resolved,
    waitingForYou: awaitingClaude(t),
    ...(t.askedClaude && { askedBy: t.askedClaude.by }),
    messages: t.messages.map((m) => ({ from: whoSaid(m, store), body: m.body, at: m.createdAt })),
  };
}

/** What the comment tools share: the threads, how to preview edits, the status line and who is writing. */
interface CommentToolsContext {
  server: McpServer;
  comments: ClaudeComments;
  suggest: (s: Suggestion) => Promise<Refusable>;
  setStatus: (status: AgentStatus | null) => void;
  who: () => Actor;
  /** Why this session mustn't act on a thread: another is answering it. */
  held: (id: string) => string | undefined;
}

/** list_comments, reply_to_comment, resolve_comment and suggest_edits. */
export function registerCommentTools(
  server: McpServer,
  comments: ClaudeComments,
  suggest: (s: Suggestion) => Promise<Refusable>,
  setStatus: (status: AgentStatus | null) => void,
  who: () => Actor,
  { takes, taker }: { takes: EditTakes; taker: Taker },
) {
  const held = (id: string) => threadHeld(takes, comments.get(id), taker);
  const ctx = { server, comments, suggest, setStatus, who, held };
  registerListComments(ctx);
  registerReplyToComment(ctx);
  registerResolveComment(ctx);
  registerSuggestEdits(ctx);
}

const threadOutcome = (comments: ClaudeComments) => (result: Thread | string) =>
  typeof result === 'string' ? error(result) : text(threadForClaude(result, comments));

function registerListComments({ server, comments }: CommentToolsContext) {
  server.registerTool(
    'list_comments',
    {
      title: 'List comment threads',
      description:
        'Comment threads people left in the canvas: where each is pinned (element selector, text and html on a page, ' +
        'a spot on a screen, a whole document (read it with read_doc), or on the canvas), whether it is waiting for your answer, and the messages.',
      inputSchema: {
        status: z.enum(['open', 'resolved', 'all']).default('open').describe('Which threads (default: open).'),
        page: z.string().max(2048).optional().describe('Only threads on this page, e.g. "/orders".'),
        waiting: z.boolean().optional().describe('Only threads the user asked you about that await your answer.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ status, page, waiting }) => {
      const threads = comments
        .list()
        .filter((t) => status === 'all' || t.resolved === (status === 'resolved'))
        .filter((t) => !page || ('page' in t.anchor && samePage(t.anchor.page, page)))
        .filter((t) => !waiting || awaitingClaude(t));
      const said = threads.map((t) => threadForClaude(t, comments));
      return text({
        note: COMMENTS_NOTE,
        ...(said.some((t) => t.private) && { privateNote: PRIVATE_NOTE }),
        threads: said,
      });
    },
  );
}

function registerReplyToComment({ server, comments, setStatus, who, held }: CommentToolsContext) {
  const outcome = threadOutcome(comments);
  server.registerTool(
    'reply_to_comment',
    {
      title: 'Reply in a comment thread',
      description:
        'Answer in a thread, shown to the user in the canvas under your name: what you changed (with file:line), ' +
        'what you suggest, or a question. Replying to a resolved thread reopens it.',
      inputSchema: {
        id: z.string().describe('The thread id, e.g. "t_m3k9a01xyz".'),
        body: z.string().min(1).max(10_000).describe('Your reply.'),
      },
    },
    async ({ id, body }) => {
      const no = held(id);
      if (no) return error(no);
      const page = comments.get(id)?.anchor;
      setStatus({ text: 'Replied to a comment', ...(page && 'page' in page && { page: page.page }) });
      return outcome(await comments.reply(id, body, who()));
    },
  );
}

function registerResolveComment({ server, comments, who, held }: CommentToolsContext) {
  const outcome = threadOutcome(comments);
  server.registerTool(
    'resolve_comment',
    {
      title: 'Resolve a comment thread',
      description:
        'Mark a thread resolved once its request is fully handled (after mark_applied for any edit it became). ' +
        'Optionally post a closing note first.',
      inputSchema: {
        id: z.string().describe('The thread id.'),
        note: z.string().min(1).max(10_000).optional().describe('A closing reply, e.g. "Done in src/Card.tsx:12".'),
      },
    },
    async ({ id, note }) => {
      const no = held(id);
      if (no) return error(no);
      if (note) {
        const replied = await comments.reply(id, note, who());
        if (typeof replied === 'string') return error(replied);
      }
      return outcome(await comments.setResolved(id, true, who()));
    },
  );
}

function registerSuggestEdits({ server, comments, suggest, setStatus, who, held }: CommentToolsContext) {
  const outcome = threadOutcome(comments);
  server.registerTool(
    'suggest_edits',
    {
      title: 'Suggest edits for a comment thread',
      description:
        'Turn a thread into concrete visual edits on its element, previewed live in the canvas as unsent edits. The ' +
        'user checks them and sends them (they then come back through get_pending_edits, with "thread" set to this ' +
        "thread's id), so nothing changes in source yet. Once they're applied and verified, the canvas resolves the " +
        'thread. Your note is posted as your reply in the thread. Only for threads pinned to an element.',
      inputSchema: {
        id: z.string().describe('The thread id.'),
        changes: z
          .array(
            z.object({
              prop: z.enum(STYLE_PROPS).describe('The CSS property.'),
              value: z.string().min(1).max(100).describe('The new CSS value, e.g. "16px" or "600".'),
              breakpoint: z
                .enum(DEVICE_NAMES)
                .optional()
                .describe("Only at this device's width range, when the comment is about one screen size."),
            }),
          )
          .min(1)
          .max(MAX_SUGGESTED_CHANGES),
        note: z.string().min(1).max(10_000).describe('What you suggest and why, posted as your reply in the thread.'),
      },
    },
    async ({ id, changes, note }) => {
      const t = comments.get(id);
      const no = held(id);
      if (no) return error(no);
      if (!t) return error(`No thread with id ${id}. Call list_comments for the current list.`);
      if (t.anchor.kind !== 'element') {
        return error(
          'That thread is pinned to a screen or the canvas, not an element: change the source and reply instead.',
        );
      }
      // Blocks find nothing, so the element is looked for by what was recorded, which goes to its page and no further.
      const kept = comments.pinnedTo?.(id);
      const { page, selector, text: elText, html } = kept?.kind === 'element' ? kept : t.anchor;
      const result = await suggest({ thread: id, page, selector, text: elText, html, changes });
      // The note says what's now on the screen, so it only goes up if something is.
      if (typeof result === 'string') return error(result);
      if (result?.error) return error(result.error);
      setStatus({ text: 'Suggested edits', page });
      return outcome(await comments.reply(id, note, who()));
    },
  );
}
