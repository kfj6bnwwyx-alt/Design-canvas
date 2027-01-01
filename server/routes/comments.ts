import type http from 'node:http';
import { type CommentAnchor, isOnlyToLook, parseAnchor, type Thread } from '../../src/shared/comment.ts';
import { parseElementRef } from '../../src/shared/elementRef.ts';
import { BAD_CHOICE, parseRunChoice } from '../../src/shared/runChoice.ts';
import { CANVAS } from '../activity.ts';
import { THREAD_KEY, waitsToBeLookedAt } from '../canvas/threadTakes.ts';
import { isHiddenThread } from '../comments/forClaude.ts';
import { json } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { api, at, type Handler, onBody, type Route } from './route.ts';

type Body = Record<string, unknown>;

const HIDDEN_FROM_CLAUDE = 'This document is hidden from Claude, so it can’t be asked about it.';

/** Such a thread is given to no session that is connected, so with no run to be had it would wait for good. */
const nobodyToLook = (why: string) =>
  `The last comment here is from outside, so only a run from the board may look at it, and there is none: ${why} Say in the thread what you want done, and ask again.`;

type Comments = RouteOptions['comments'];
type Change = (id: string, body: Body) => Promise<Thread | string>;
type AnchoredChange = (anchor: CommentAnchor, body: Body) => Promise<Thread | string>;

const breakpointIn = (body: Body) => (typeof body.breakpoint === 'string' ? body.breakpoint : undefined);

/** How a comment route answers: with every thread and the store's revision, plus the one it touched, or why not. */
function commentAnswers(comments: Comments) {
  const answer = (res: http.ServerResponse, extra: object = {}) =>
    json(res, { threads: comments.list(), rev: comments.revision(), ...extra });

  const refused = (res: http.ServerResponse, why: string, known: boolean) =>
    json(res, { error: why }, why === comments.trouble() ? 409 : known ? 400 : 404);

  return { answer, refused };
}

/** The two shapes of change to a thread: by the id in the body, and by an anchor in the body. */
function commentChanges(comments: Comments) {
  const { answer, refused } = commentAnswers(comments);

  /** A change to one thread, by the id in the body. */
  const changing = (change: Change): Handler =>
    onBody(async (body, res) => {
      const id = typeof body.id === 'string' ? body.id : '';
      const result = await change(id, body);
      if (typeof result === 'string') return refused(res, result, !!comments.get(id));
      return answer(res, { thread: result });
    });

  /** The same, for a change that needs an anchor. */
  const withAnchor =
    (use: AnchoredChange): Handler =>
    (req, res) =>
      onBody(async (body) => {
        const anchor = parseAnchor(body.anchor);
        if (!anchor) return json(res, { error: 'need an anchor' }, 400);
        const result = await use(anchor, body);
        if (typeof result === 'string') {
          return refused(res, result, body.id === undefined || !!comments.get(String(body.id)));
        }
        return answer(res, { thread: result });
      })(req, res);

  return { answer, changing, withAnchor };
}

/**
 * A comment's element as the page of an opened thread says it now (src/shell/describeAgain.ts). The list it is held to
 * is the one the project's file has as this is asked, never what the request says.
 */
const describing = ({ comments, privateNow }: RouteOptions): Handler =>
  onBody(async (body, res) => {
    const element = parseElementRef(body.element);
    if (!element) return json(res, { error: 'need an element' }, 400);
    const id = typeof body.id === 'string' ? body.id : '';
    await privateNow.refresh();
    const result = await comments.describeAgain(id, element, privateNow.selectors());
    const { answer, refused } = commentAnswers(comments);
    return typeof result === 'string' ? refused(res, result, !!comments.get(id)) : answer(res, { thread: result });
  });

/**
 * The shell's side of the comment store: list threads, start one, and change one. Each answers with every thread and the
 * store's revision, plus the one it touched.
 */
export function commentRoutes(options: RouteOptions): Route[] {
  const { comments, person, hiddenDocs, runs } = options;
  const { answer, changing, withAnchor } = commentChanges(comments);
  /** Whether it's on a document hidden from Claude, which then can't be asked about it. */
  const onHidden = (anchor: CommentAnchor) => isHiddenThread({ anchor }, hiddenDocs());

  return [
    at(api('comments'), (_req, res) => answer(res), 'GET'),
    at(
      api('comments'),
      withAnchor(async (anchor, body) => {
        const run = parseRunChoice(body.run);
        if (!run) return BAD_CHOICE;
        return comments.create({ anchor, breakpoint: breakpointIn(body), body: body.body }, person, {
          // The tab knows its card was just hidden before its save of the board says so.
          hidden: body.hidden === true || onHidden(anchor),
          run,
        });
      }),
      'POST',
    ),
    at(
      api('comments/reply'),
      changing(async (id, body) => {
        const run = parseRunChoice(body.run);
        return run ? comments.reply(id, body.body, person, run) : BAD_CHOICE;
      }),
      'POST',
    ),
    at(
      api('comments/resolve'),
      changing((id, body) => comments.setResolved(id, body.resolved !== false, person)),
      'POST',
    ),
    at(
      api('comments/move'),
      withAnchor((anchor, body) => comments.move(String(body.id ?? ''), anchor, breakpointIn(body), person)),
      'POST',
    ),
    at(api('comments/describe'), describing(options), 'POST'),
    at(
      api('comments/delete'),
      changing((id) => comments.remove(id, person)),
      'POST',
    ),
    at(
      api('comments/ask'),
      changing(async (id, body) => {
        const run = parseRunChoice(body.run);
        if (!run) return BAD_CHOICE;
        const thread = comments.get(id);
        const asking = body.asking !== false;
        if (thread && asking && onHidden(thread.anchor)) return HIDDEN_FROM_CLAUDE;
        const { unavailable } = runs.state();
        if (thread && asking && unavailable && isOnlyToLook(thread)) return nobodyToLook(unavailable);
        // Nobody but a run of its own may take it, so one with none is asked about anew rather than left to wait.
        if (thread && asking && waitsToBeLookedAt(thread) && !runs.isOn(`${THREAD_KEY}${id}`))
          await comments.ask(id, false, CANVAS);
        return comments.ask(id, asking, person, run);
      }),
      'POST',
    ),
  ];
}
