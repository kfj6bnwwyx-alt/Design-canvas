import type { IncomingMessage, ServerResponse } from 'node:http';
import { parseBoard } from '../../src/model/boardParse.ts';
import { MAX_FITS_BYTES } from '../../src/model/fitsParse.ts';
import type { Actor } from '../../src/shared/activity.ts';
import { DRAFT_BASE, draftSlug, MAX_DRAFT } from '../../src/shared/drafts.ts';
import { isObject } from '../../src/shared/guards.ts';
import { parseOutcomeReport } from '../../src/shared/outcome.ts';
import { SINCE } from '../../src/shared/savedBoard.ts';
import type { ActivityLog } from '../activity.ts';
import type { BoardFile } from '../board.ts';
import { boardConflict } from '../boardConflict.ts';
import { stampOf } from '../boardStamp.ts';
import { keepSavedDocSlugs } from '../documents.ts';
import type { DraftFiles } from '../drafts.ts';
import { type EventStream, TAB_ID } from '../events.ts';
import type { FitsFile } from '../fitsFile.ts';
import { BadRequest, json, readJson, refuse } from '../http.ts';
import { readyChanges } from '../readyChanges.ts';
import type { RouteOptions } from '../routes.ts';
import type { SaveChain } from '../saveChain.ts';
import { keepSavedHidden } from '../savedBoardKeep.ts';
import type { TrackedEditsFile } from '../trackedEdits.ts';
import { answer, api, at, fromBody, type Handler, onBody, type Route } from './route.ts';

/** A whole draft as JSON: every quote and line in it can take two bytes. */
const MAX_DRAFT_BODY = MAX_DRAFT * 2 + 1000;

/** Who saved a board, as the tab says in `savedBy`: an id, bounded, or nothing. */
function savedByOf(sent: Record<string, unknown>): string | undefined {
  const by = sent.savedBy;
  return typeof by === 'string' && by.length > 0 && by.length <= 64 ? by : undefined;
}

/** How the other tabs hear of a save: told at once, or able to ask later. */
interface Announcing {
  events: EventStream;
  saves: SaveChain;
}

interface SignedBy {
  activity: ActivityLog;
  person: Actor;
}

/** Ready for dev is advisory, so who set it and when is kept: the log's time is when the save arrived. */
function recordReady(before: unknown, after: unknown, signedBy: SignedBy): void {
  for (const c of readyChanges(before, after)) {
    signedBy.activity.recordScreen(c.ready ? 'ready' : 'unready', c, signedBy.person);
  }
}

/** The pages a board's screens show; none for something that isn't a board. */
const pagesOf = (board: unknown): string[] => parseBoard(board)?.frames.map((f) => f.path) ?? [];

/** A board a tab sent to be saved: held back if it was built on an older one, else saved with what the server keeps. */
function saveSent(
  body: unknown,
  savedBoard: BoardFile,
  signedBy: SignedBy,
  { events, saves }: Announcing,
  drafts: DraftFiles,
  res: ServerResponse,
): unknown {
  if (!isObject(body)) return json(res, { error: 'expected a board' }, 400);
  const { base, force, unhid, ...sent } = body;
  // A save built on an older board than the one on disk is held back, with the stamp that's there, unless the
  // person chose to keep it: the tab says so, and shows a notice. `keepSavedHidden` still guards what it hides.
  const conflict = force === true ? null : boardConflict(savedBoard.get(), body);
  if (conflict !== null) return json(res, { conflict: true, savedAt: conflict }, 409);
  // A tab that missed a save can't un-hide or take off what the saved board hides from Claude.
  const { board: safe, kept } = keepSavedHidden(savedBoard.get(), sent, base, unhid);
  // A document card already saved keeps its saved name: only the server renames one. The tab is told, to follow.
  const { board, corrected } = keepSavedDocSlugs(savedBoard.get(), safe);
  recordReady(savedBoard.get(), board, signedBy);
  const before = stampOf(savedBoard.get());
  const shown = pagesOf(savedBoard.get());
  const savedBy = savedByOf(sent);
  return savedBoard.set(board).then(async (savedAt) => {
    // Never fails a save: without it a draft's days count from when it was written.
    await drafts.markLeft(shown, pagesOf(board)).catch(() => {});
    // The other open tabs are told, as for a board changed outside: the saving tab is named so that it needn't reload.
    if (savedAt !== before) {
      if (savedBy) saves.saved(before, savedAt);
      events.send('board-changed', { savedAt, savedBy });
    }
    json(res, { savedAt, ...(corrected && { docSlugs: corrected }), ...(kept && { kept }) });
  });
}

/** The board as saved, and, for a tab that has one already, whether everything since was saved by a tab. */
function savedAnswer(req: IncomingMessage, savedBoard: BoardFile, saves: SaveChain): unknown {
  const board = savedBoard.get();
  const since = req.headers[SINCE];
  if (typeof since !== 'string' || !isObject(board)) return board;
  return { ...board, savedByTabs: saves.leads(since === 'none' ? null : Number(since), stampOf(board)) };
}

/** The saved board: `GET`, `POST` and `DELETE` of `.canvas/board.json`. Deleting it takes the edits made on it too. */
function savedBoardRoute(
  savedBoard: BoardFile,
  trackedEdits: TrackedEditsFile,
  fits: FitsFile,
  signedBy: SignedBy,
  announcing: Announcing,
  drafts: DraftFiles,
): Handler {
  return (req, res) => {
    if (req.method === 'GET') return json(res, savedAnswer(req, savedBoard, announcing.saves));
    if (req.method === 'DELETE') {
      // The edits made on a board's screens, and what their pages measured, go with it: they name screens that are no more.
      const shown = pagesOf(savedBoard.get());
      return Promise.all([savedBoard.clear(), trackedEdits.clear(), fits.clear(), drafts.markLeft(shown, [])]).then(
        () => json(res, { ok: true }),
        (err: Error) => json(res, { error: err.message }, 500),
      );
    }
    if (req.method !== 'POST') return json(res, { error: 'method not allowed' }, 405);
    return readJson(req)
      .then((body) => saveSent(body, savedBoard, signedBy, announcing, drafts, res))
      .catch((err: Error) => refuse(res, err));
  };
}

/** What the screens' pages measured: `GET`, `PUT` and `DELETE` of `.canvas/fits.json`, stored as sent. */
function fitsRoute(fits: FitsFile): Handler {
  const done = (res: ServerResponse, work: Promise<void>) =>
    work.then(
      () => json(res, { ok: true }),
      (err: Error) => json(res, { error: err.message }, 500),
    );
  return (req, res) => {
    if (req.method === 'GET') return json(res, fits.get());
    if (req.method === 'DELETE') return done(res, fits.clear());
    if (req.method !== 'PUT') return json(res, { error: 'method not allowed' }, 405);
    return readJson(req, MAX_FITS_BYTES)
      .then((body) => {
        if (!isObject(body) || !isObject(body.fits)) return json(res, { error: 'expected fits' }, 400);
        return done(res, fits.set(body));
      })
      .catch((err: Error) => refuse(res, err));
  };
}

/** One draft's text: `GET` it, or `PUT` a change made on the canvas. Only a draft that exists can be written. */
function draftRoute(drafts: DraftFiles): Handler {
  return (req, res) => {
    const slug = draftSlug(`${DRAFT_BASE}${(req.url ?? '').slice(api('drafts/').length)}`);
    if (!slug) return json(res, { error: 'not found' }, 404);
    return drafts
      .read(slug)
      .then(async (html) => {
        if (html === null) return json(res, { error: 'not found' }, 404);
        if (req.method === 'GET') return json(res, { html });
        if (req.method !== 'PUT') return json(res, { error: 'method not allowed' }, 405);
        await drafts.write(slug, await draftFromBody(req));
        json(res, { ok: true });
      })
      .catch((err: Error) => refuse(res, err));
  };
}

async function draftFromBody(req: IncomingMessage): Promise<string> {
  const body = (await readJson(req, MAX_DRAFT_BODY)) as { html?: unknown } | null;
  if (typeof body?.html !== 'string' || !body.html) throw new BadRequest('need html', 400);
  if (body.html.length > MAX_DRAFT) throw new BadRequest('That draft is too large to save.', 413);
  return body.html;
}

/** What the shell reports about its board, the board as saved, and draft screens. */
export function boardRoutes(o: RouteOptions): Route[] {
  return [
    at(
      api('proposal-outcome'),
      fromBody((body) => {
        const report = parseOutcomeReport(body);
        return { heard: !!report && o.claude.outcomes.report(report) };
      }),
      'POST',
    ),
    at(
      api('commands/claim'),
      // Every open tab hears what Claude asks of the board; the first to claim a request acts on it and answers it.
      onBody(async (body, res) => {
        const { id, tab } = body;
        const valid = typeof id === 'string' && typeof tab === 'string' && TAB_ID.test(tab);
        json(res, { won: valid && (await o.claude.outcomes.claim(id, tab)) });
      }),
      'POST',
    ),
    at(
      api('names'),
      fromBody((body) => ({ count: o.claude.reportNames(body) })),
      'POST',
    ),
    at(
      api('board'),
      fromBody((body) => {
        const { notes, lines } = o.claude.reportBoard(body);
        return { notes: notes.length, lines: lines.length };
      }),
      'POST',
    ),
    at(api('agent'), (_req, res) => json(res, o.claude.status())),
    at(
      api('board/saved'),
      savedBoardRoute(o.savedBoard, o.trackedEdits, o.fits, { activity: o.activity, person: o.person }, o, o.drafts),
    ),
    at(
      api('board/merge-sides'),
      // A tab's choice on a board file left with merge markers: the other tabs follow it as they would a pull.
      (_req, res) =>
        o.savedBoard.mergeSides().then(
          (savedAt) => {
            if (savedAt === null) return json(res, { error: "The board file isn't a merge of two boards." }, 409);
            o.events.send('board-changed', { savedAt });
            json(res, { savedAt });
          },
          (err: Error) => json(res, { error: err.message }, 500),
        ),
      'POST',
    ),
    at(api('fits'), fitsRoute(o.fits)),
    at(api('drafts'), (_req, res) => answer(res, o.drafts.createBlank()), 'POST'),
    {
      path: api('drafts/*'),
      matches: (path) => path.startsWith(api('drafts/')),
      handle: draftRoute(o.drafts),
    },
  ];
}
