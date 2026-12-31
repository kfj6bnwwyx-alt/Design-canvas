import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { Actor } from '../../src/shared/activity.ts';
import type { AgentStatus } from '../../src/shared/agentStatus.ts';
import {
  awaitingClaude,
  type CommentAnchor,
  type CommentMessage,
  cameFromIssue,
  describeAnchor,
  isOnlyToLook,
  isOutside,
  outsiders,
  requestIn,
  type Thread,
} from '../../src/shared/comment.ts';
import { DEVICE_NAMES } from '../../src/shared/devices.ts';
import { samePage } from '../../src/shared/paths.ts';
import { PRIVATE_NOTE } from '../../src/shared/privacy.ts';
import { STYLE_PROPS } from '../../src/shared/protocol.ts';
import { MAX_SUGGESTED_CHANGES, type Suggestion } from '../../src/shared/suggestion.ts';
import { notYours, waitsToBeLookedAt } from '../canvas/threadTakes.ts';
import type { Look } from '../claude/lookOnly.ts';
import { LOOK_AT_THREAD } from '../claude/threadPrompt.ts';
import type { Refusable } from '../claudeOnCanvas.ts';
import type { ClaudeComments } from '../comments/forClaude.ts';
import { ISSUE_PLACE, MAX_PLACE, outsideForClaude, seenText, withoutMiddle } from '../comments/outside.ts';
import type { EditTakes, Taker } from '../editTakes.ts';
import { isPrivate, quietElement } from '../privateElement.ts';
import { THREADS_NOTE } from './instructions.ts';
import { error, text } from './replies.ts';

/** Who wrote a message. It's only "you" if the canvas saw Claude write it: a file can say whatever it likes of itself. */
function whoSaid(m: CommentMessage, store: Pick<ClaudeComments, 'wroteHere'>): string {
  if (!store.wroteHere(m.id)) return `${m.author.name} (from the saved file)`;
  return m.author.kind === 'claude' ? 'you' : m.author.name;
}

function messageForClaude(m: CommentMessage, store: Pick<ClaudeComments, 'wroteHere'>) {
  return isOutside(m) ? outsideForClaude(m) : { from: whoSaid(m, store), body: m.body, at: m.createdAt };
}

/** A place read from an issue, as short as finding the element needs: its author could have put anything in it. */
function anchorFrom(t: Thread): CommentAnchor {
  const a = t.anchor;
  if (!cameFromIssue(t) || a.kind === 'canvas' || a.kind === 'doc') return a;
  const seen = (s: string) => seenText(s, MAX_PLACE);
  if (a.kind === 'screen') return { ...a, page: seen(a.page) };
  return { ...a, page: seen(a.page), selector: seen(a.selector), text: seen(a.text), html: seen(a.html) };
}

/** What a waiting thread with comments from outside asks for: the words of whoever is at the canvas, or the canvas's. */
const askedOf = (t: Thread): string => requestIn(t)?.body ?? LOOK_AT_THREAD;

/** The device it was left on. One an issue names is a device's name or nothing. */
const breakpointOf = (t: Thread): string | undefined =>
  !cameFromIssue(t) || DEVICE_NAMES.some((name) => name === t.breakpoint) ? t.breakpoint : undefined;

/** The place itself, without what only the canvas has a use for. */
function placeFor(a: CommentAnchor) {
  if (a.kind === 'element') return { kind: a.kind, page: a.page, selector: a.selector, text: a.text, html: a.html };
  if (a.kind === 'screen') return { kind: a.kind, page: a.page };
  if (a.kind === 'doc') return { kind: a.kind, document: a.slug };
  return { kind: a.kind, x: a.x, y: a.y };
}

const NOT_WAITING_FOR_YOU = 'It was asked about only to be looked at, which a run of the canvas’s own does. Leave it.';

/**
 * A thread as Claude sees it: where it is, whether it waits for an answer, and who said what. One that is only to be
 * looked at waits for nobody but the run that `looks` at it.
 */
export function threadForClaude(t: Thread, store: Pick<ClaudeComments, 'wroteHere'>, looks = false) {
  // Before a place from an issue is cut short, which could cut off what says it is private.
  const on = t.anchor.kind === 'element' ? quietElement(t.anchor) : t.anchor;
  const a = anchorFrom({ ...t, anchor: on });
  const breakpoint = breakpointOf(t);
  const others = !looks && waitsToBeLookedAt(t);
  const waiting = awaitingClaude(t) && !others;
  const { kept, leftOut } = withoutMiddle(t.messages, isOutside);
  return {
    id: t.id,
    where: describeAnchor(a),
    anchor: placeFor(a),
    // What it is on was left out on purpose, being marked private.
    ...(on.kind === 'element' && isPrivate(on) && { private: true as const }),
    ...(cameFromIssue(t) && { placeFrom: ISSUE_PLACE }),
    ...(breakpoint && { breakpoint }),
    resolved: t.resolved,
    waitingForYou: waiting,
    ...(others && { note: NOT_WAITING_FOR_YOU }),
    ...(t.askedClaude && { askedBy: t.askedClaude.by }),
    ...(waiting && outsiders(t).length && { request: askedOf(t) }),
    ...(leftOut && { outsideLeftOut: leftOut }),
    messages: kept.map((m) => messageForClaude(m, store)),
  };
}

/** What the comment tools share: the threads, how to preview edits, the status line and who is writing. */
interface CommentToolsContext {
  server: McpServer;
  comments: ClaudeComments;
  suggest: (s: Suggestion) => Promise<Refusable>;
  setStatus: (status: AgentStatus | null) => void;
  who: () => Actor;
  /** Why this session mustn't act on a thread: another is answering it, or it was only to look at a different one. */
  held: (id: string) => string | undefined;
  /** The one thread this session is a run's that only looks at it. */
  look?: Look;
}

/** list_comments, reply_to_comment, resolve_comment and suggest_edits. */
export function registerCommentTools(
  server: McpServer,
  comments: ClaudeComments,
  suggest: (s: Suggestion) => Promise<Refusable>,
  setStatus: (status: AgentStatus | null) => void,
  who: () => Actor,
  { takes, taker, look }: { takes: EditTakes; taker: Taker; look?: Look },
) {
  const held = (id: string) => notYours(takes, comments.get(id), taker, look);
  const ctx = { server, comments, suggest, setStatus, who, held, look };
  registerListComments(ctx);
  registerReplyToComment(ctx);
  registerResolveComment(ctx);
  registerSuggestEdits(ctx);
}

/** What to do where a suggestion can't be shown. Where nobody here asked for a change, the source is left alone. */
const insteadOf = (t: Thread): string =>
  isOnlyToLook(t) ? 'say what you suggest in a reply' : 'change the source and reply';

const threadOutcome = (comments: ClaudeComments, look?: Look) => (result: Thread | string) =>
  typeof result === 'string' ? error(result) : text(threadForClaude(result, comments, result.id === look?.thread));

function registerListComments({ server, comments, look }: CommentToolsContext) {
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
        .map((t) => threadForClaude(t, comments, t.id === look?.thread));
      const said = threads.filter((t) => !waiting || t.waitingForYou);
      return text({
        note: THREADS_NOTE,
        ...(said.some((t) => t.private) && { privateNote: PRIVATE_NOTE }),
        threads: said,
      });
    },
  );
}

function registerReplyToComment({ server, comments, setStatus, who, held, look }: CommentToolsContext) {
  const outcome = threadOutcome(comments, look);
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

function registerResolveComment({ server, comments, who, held, look }: CommentToolsContext) {
  const outcome = threadOutcome(comments, look);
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

function registerSuggestEdits({ server, comments, suggest, setStatus, who, held, look }: CommentToolsContext) {
  const outcome = threadOutcome(comments, look);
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
      if (t.anchor.kind !== 'element')
        return error(`That thread is pinned to a screen or the canvas, not an element: ${insteadOf(t)} instead.`);
      // Blocks find nothing, so the element is looked for by what was recorded, which goes to its page and no further.
      const kept = comments.pinnedTo?.(id);
      const { page, selector, text: elText, html } = kept?.kind === 'element' ? kept : t.anchor;
      const result = await suggest({ thread: id, page, selector, text: elText, html, changes });
      // The note says what's now on the screen, so it only goes up if something is.
      const why = typeof result === 'string' ? result : result?.error;
      if (why) return error(`${why} You can ${insteadOf(t)} instead.`);
      setStatus({ text: 'Suggested edits', page });
      return outcome(await comments.reply(id, note, who()));
    },
  );
}
