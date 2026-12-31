import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MAX_STATUS } from '../../src/shared/agentStatus.ts';
import { DEVICE_NAMES } from '../../src/shared/devices.ts';
import { draftFile, draftSlug } from '../../src/shared/drafts.ts';
import { MAX_SELECTOR } from '../../src/shared/elementRef.ts';
import { resolveName } from '../../src/shared/names.ts';
import type { ScreenRequest } from '../../src/shared/proposal.ts';
import { STYLE_PROPS } from '../../src/shared/protocol.ts';
import { ARRANGE_BY } from '../../src/shared/screenCommands.ts';
import { type Story, storyId } from '../../src/shared/stories.ts';
import { plural } from '../../src/shared/text.ts';
import type { EditStore } from '../edits.ts';
import { type AddReport, addedScreen, addVerdict, record } from './addVerdict.ts';
import { registerHeadingTools } from './headingTools.ts';
import { COMMENTS_NOTE } from './instructions.ts';
import { registerLineTools } from './lineTools.ts';
import { registerNoteTools } from './noteTools.ts';
import { catchAllWarning, whyPageMissing } from './pageCheck.ts';
import { pagePath, pageToLoad } from './pagePath.ts';
import { error, outcomeOf, text } from './replies.ts';
import { screenHeight } from './screenHeight.ts';
import type { McpOptions } from './server.ts';
import { redirectNote, seenNote } from './shotNotes.ts';
import { splitSetsNote } from './splitSets.ts';
import { oncePerCall, whyStoryMissing } from './storyTools.ts';

/** Said where the board is read and no canvas tab has reported it. */
const NO_TAB =
  'No canvas tab has reported the board yet, so this may not be the whole board: ask the user to open the canvas, then call again.';

/** At one go: more would be a board nobody can read. */
const MAX_AT_ONCE = 20;

/** Which screens there are, and changing them. */
function registerScreenTools(server: McpServer, options: BoardOptions) {
  const { names } = options;
  server.registerTool(
    'list_screens',
    {
      title: 'List the screens on the board',
      description:
        'The screens on the canvas, each with its name (usable with resolve_name and propose_variant), page and ' +
        'device. height is how tall the screen is on the board now, in px: the height its page was fitted to (the whole ' +
        'page, so what is below the first screenful is in it) or the one set, so you can put things under it (add_note ' +
        'with side "below") and reason about what is below the fold. ready: true means someone marked the screen ready ' +
        'for dev: its design is signed off. set, when a screen has one, is a number shared by the screens that are one ' +
        'page shown at several sizes together (a set of sizes: they move as one on the board). route, when a screen has one, is the param route its page is on ' +
        '(/orders/:id): the pages of one route are one component, and share the edits made on any of them. draft is the file of a ' +
        "screen that isn't in the app yet.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const screens = names()
        .filter((n) => n.kind === 'screen')
        .map(({ name, page, device, height, ready, set, route }) => {
          const slug = draftSlug(page);
          return {
            name,
            page,
            device,
            ...(height !== undefined && { height }),
            ...(ready && { ready }),
            ...(set !== undefined && { set }),
            ...(route !== undefined && { route }),
            ...(slug && { draft: draftFile(slug) }),
          };
        });
      // The board lives in an open tab: with none, an empty list would read as a board with nothing on it.
      if (!screens.length && !options.boardNotes()) return text({ screens, note: NO_TAB });
      return text(screens);
    },
  );

  registerAddTools(server, options);
  registerArrangeTools(server, options);
}

const OK_MISSING = 'Add it anyway, for a page the user wants built: the screen stays empty until it exists.';

/** Whether a page is asked about before it's added: not one the caller wants built, and not a draft. */
const checked = (page: string, allowMissing = false) => !allowMissing && !draftSlug(page);

/** Adding screens: one, or several pages at several sizes. */
function registerAddTools(server: McpServer, options: BoardOptions) {
  const { addScreen, pageExists, whyNotKnown } = options;
  /** An app that answers every story's page can't say which exist: its index can. */
  const whyMissing = async (page: string, stories: Stories) =>
    (await whyPageMissing(page, pageExists)) ??
    (storyId(page) === null ? null : whyStoryMissing(page, await stories()));
  const add: AddChecked = async (r, allowMissing = false, stories = oncePerCall(options.stories)) => {
    const unknown = await whyNotKnown(r.page);
    if (unknown) return unknown;
    const missing = checked(r.page, allowMissing) ? await whyMissing(r.page, stories) : null;
    return missing ?? (await addScreen(r));
  };
  registerAddScreen(server, options, add);
  registerAddScreens(server, options, add);
}

type Stories = () => Promise<Story[]>;

type AddChecked = (
  r: ScreenRequest,
  allowMissing?: boolean,
  stories?: Stories,
) => ReturnType<BoardOptions['addScreen']>;

/** The pages whose existing was asked of the app, so that what it says can be doubted. */
const checkedPages = (pages: string[], allowMissing?: boolean) => pages.filter((p) => checked(p, allowMissing));

function registerAddScreen(server: McpServer, { setStatus, run, catchAll, routes }: BoardOptions, add: AddChecked) {
  server.registerTool(
    'add_screen',
    {
      title: 'Add a screen to the board',
      description:
        'Show a page of the app on the canvas, for example one you just built, at a device size and with a name. ' +
        "Doesn't change source. If a screen already shows that page at that size it reloads, takes the new name and height, and " +
        'comes into view instead of being added twice. A page the app answers with an error is refused. An app that ' +
        "answers every path (a single-page app) can't be asked whether a page exists: for a page the project's " +
        "routes don't name (or can't settle) the reply carries a note saying to check with screenshot_page. If the page sends the screen to another address (a redirect), the reply " +
        'says where it ended (endedAt) and which other screens already show that address (alsoShownBy). ' +
        'For several, use add_screens, then arrange_screens.',
      inputSchema: {
        page: pageToLoad(run).describe('The page, as a path on the app: "/checkout".'),
        name: z.string().min(1).max(60).optional().describe('What to call the screen, e.g. "Checkout".'),
        device: z.enum(DEVICE_NAMES).optional().describe('The screen size. Laptop if left out.'),
        height: screenHeight(),
        allow_missing: z.boolean().optional().describe(OK_MISSING),
      },
    },
    async ({ allow_missing, ...r }) => {
      const verdict = addVerdict(await add(r, allow_missing));
      if (verdict.kind === 'refused') return error(verdict.why);
      const existed = verdict.kind === 'skipped';
      const moved = verdict.kind === 'added' ? verdict.movedTo : undefined;
      setStatus({
        text: `${existed ? `Showed ${r.name ?? r.page} on the board` : `Added ${r.name ?? r.page} to the board`}`,
        page: r.page,
      });
      const catchNote = await catchAllWarning(checkedPages([r.page], allow_missing), catchAll, routes);
      const { endedAt, alsoShownBy, note: movedNote } = addedScreen(r.page, r.device ?? 'Laptop', moved);
      const note = [movedNote, catchNote].filter(Boolean).join(' ');
      return text({
        ok: true,
        page: r.page,
        device: r.device ?? 'Laptop',
        ...(r.height !== undefined && { height: r.height }),
        ...(existed && { existed: true }),
        ...(endedAt && { endedAt }),
        ...(alsoShownBy && { alsoShownBy }),
        ...(note && { note }),
      });
    },
  );
}

function registerAddScreens(server: McpServer, options: BoardOptions, add: AddChecked) {
  const { setStatus, run, catchAll, routes } = options;
  server.registerTool(
    'add_screens',
    {
      title: 'Add several screens to the board',
      description:
        'Show several pages at once, each at each of the sizes given. Like add_screen for each. It says which it ' +
        'added, which it skipped because the board already had them (those were reloaded, and renamed if you gave ' +
        "a name) and which it couldn't add and why. An added screen whose page sent it to another address (a " +
        'redirect) says where it ended (endedAt) and which screens already show that address (alsoShownBy). ' +
        'Finish with arrange_screens.',
      inputSchema: {
        pages: z
          .array(
            z.object({
              page: pageToLoad(run).describe('A path on the app: "/checkout".'),
              name: z.string().min(1).max(60).optional().describe('What to call it, e.g. "Checkout".'),
            }),
          )
          .min(1)
          .max(MAX_AT_ONCE),
        devices: z.array(z.enum(DEVICE_NAMES)).min(1).optional().describe('The sizes. Laptop if left out.'),
        allow_missing: z.boolean().optional().describe(OK_MISSING),
      },
    },
    async ({ pages, devices = ['Laptop'], allow_missing }) => {
      const report: AddReport = { added: [], skipped: [], refused: [] };
      const stories = oncePerCall(options.stories);
      for (const { page, name } of pages) {
        for (const device of devices) {
          const verdict = addVerdict(await add({ page, device, ...(name && { name }) }, allow_missing, stories));
          record(report, page, device, verdict);
        }
      }
      if (report.added.length) setStatus({ text: `Added ${plural(report.added.length, 'screen')} to the board` });
      const unchecked = checkedPages(
        pages.map((p) => p.page),
        allow_missing,
      );
      const note = await catchAllWarning(unchecked, catchAll, routes);
      return text({ ...report, ...(note && { note }) });
    },
  );
}

const doneOrWhy = (why: string | null) => (why ? error(why) : text({ ok: true }));

/** Tidying the board: taking screens off it and laying them out. */
function registerArrangeTools(server: McpServer, { removeScreens, arrangeScreens, names }: BoardOptions) {
  server.registerTool(
    'remove_screen',
    {
      title: 'Take a screen off the board',
      description:
        "Take a page's screen off the canvas, at one size or at all of them: one added by mistake, say, or the empty " +
        'first screen. Or one screen by its name, to take one of two screens of a page at a size. It only changes the board, and undo in the canvas brings it back. Variants stay. It is refused, ' +
        'and removes nothing, if one of the screens is marked ready for dev (ask the user first) or if they are all ' +
        'the screens the board has: it keeps one.',
      inputSchema: {
        page: pagePath().optional().describe('The page the screen shows, as in list_screens. Or give name.'),
        device: z.enum(DEVICE_NAMES).optional().describe('Only the screen at this size. Every size if left out.'),
        name: z
          .string()
          .max(200)
          .optional()
          .describe('One screen, by its name in list_screens ("Orders · /orders · Laptop (2)").'),
      },
    },
    async (r) => doneOrWhy(await removeScreens(r)),
  );

  server.registerTool(
    'arrange_screens',
    {
      title: 'Lay the screens out',
      description:
        'Lay out every screen in a grid and fit the board in view, so that people can read it. Call it after adding ' +
        'several, or when asked to present. By page gives each page a row with its sizes lined up in columns; by device ' +
        'gives each size a row, which splits a set of sizes (see set in list_screens) across rows: the reply then says ' +
        'how many were split, and by page keeps each set together. It moves only screens on the board, and undo in ' +
        'the canvas puts them back.',
      inputSchema: {
        by: z.enum(ARRANGE_BY).optional().describe('What each row is. Page if left out.'),
        pages: z.array(pagePath()).optional().describe('The pages in the order to show them. The rest follow.'),
        hide_controls: z
          .boolean()
          .optional()
          .describe("Hide the canvas's toolbar and panel, to show the board to people. Only if they want to present."),
      },
    },
    async ({ by = 'page', pages, hide_controls }) => {
      const why = arrangeScreens({ by, ...(pages && { pages }), ...(hide_controls && { hideControls: true }) });
      if (why) return error(why);
      const note = splitSetsNote(names(), by);
      return text({ ok: true, ...(note && { note }) });
    },
  );
}

/** Claude's own presence: saying what it's doing, and seeing what it did. */
function registerPresenceTools(server: McpServer, { setStatus, screenshot, seen, run, whyNotKnown }: BoardOptions) {
  server.registerTool(
    'set_status',
    {
      title: 'Say what you are doing',
      description:
        'Show the user what you are working on, in a line on the canvas and a marker on the screen showing the page, ' +
        'or on the element when you name one. ' +
        'Call it when you start each piece of work, before the slow part. It fades after a minute with no activity; ' +
        'empty text clears it. It changes only what the canvas shows, nothing in the project.',
      inputSchema: {
        text: z.string().max(MAX_STATUS).describe('A few words, e.g. "Building the checkout page". Empty clears it.'),
        page: pagePath().optional().describe('The page you are working on: "/checkout".'),
        selector: z
          .string()
          .min(1)
          .max(MAX_SELECTOR)
          .optional()
          .describe('With page: the one element of it you are working on, so the marker sits there.'),
      },
      // It changes what the canvas shows, though nothing in the project, and again with the same text changes nothing.
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ text: status, page, selector }) => {
      setStatus(status.trim() ? { text: status, ...(page && { page, ...(selector && { selector }) }) } : null);
      return text({ ok: true });
    },
  );

  server.registerTool(
    'screenshot_page',
    {
      title: 'See a page',
      description:
        'A picture of a page of the app at a device size, so you can check how your work looks before telling the ' +
        "user it's done. It shows what the dev server serves now, wearing the edits the person sees waiting in the " +
        'canvas for that page (not sent to you, or sent and not yet verified; never a version they did not choose): ' +
        'the answer says how many, and edits: false gives the plain page, which is what to use to check that your own ' +
        'change to the source worked. It has no login, so a page behind one shows what a logged-out visitor gets (the answer says so when ' +
        "the picture ended at another address). With as_seen, it is instead a picture of the screen's last-seen snapshot, " +
        "which the user's own browser took of the page signed in: a saved copy, drawn with no scripts and no network, " +
        'so no cookie or password leaves their browser; the answer says when it was taken. as_seen needs the canvas to keep ' +
        'snapshots (not a deployed site, --no-app or a draft). A field for a password, or named like a secret, is drawn ' +
        'with nothing in it, filled in or not. It changes nothing in the project, but shows "Looking at ' +
        'the page" as your status on the canvas.',
      inputSchema: {
        page: pageToLoad(run).describe('The page, as a path on the app: "/checkout".'),
        device: z.enum(DEVICE_NAMES).optional().describe('The screen size. Laptop if left out.'),
        full_page: z.boolean().optional().describe('The whole scrolling page instead of the first screenful.'),
        as_seen: z
          .boolean()
          .optional()
          .describe(
            "The screen's last-seen snapshot (a saved copy from the user's own, signed-in browser) instead of loading the page. For a page behind a login.",
          ),
        edits: z
          .boolean()
          .optional()
          .describe(
            'Put the edits waiting in the canvas on the picture (the default). false shows the page as served, to check the source.',
          ),
      },
      // It sets the status line, so what the canvas shows changes; nothing else does.
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ page, device, full_page, as_seen, edits = true }) => {
      if (!screenshot) return error('Screenshots are not available.');
      const unknown = await whyNotKnown(page);
      if (unknown) return error(unknown);
      setStatus({ text: 'Looking at the page', page });
      try {
        if (as_seen) return await savedPicture(seen, page, device, !!full_page, edits);
        const { png, endedAt, note } = await screenshot(page, device, !!full_page, edits);
        return pictureReply(png, redirectNote(page, endedAt ?? null), note);
      } catch (err) {
        return error((err as Error).message);
      }
    },
  );
}

const pictureReply = (png: Buffer, ...notes: (string | null | undefined)[]) => {
  const said = notes.filter(Boolean).join(' ');
  return {
    content: [
      { type: 'image' as const, data: png.toString('base64'), mimeType: 'image/png' },
      ...(said ? [{ type: 'text' as const, text: said }] : []),
    ],
  };
};

/** `as_seen`: the screen's saved snapshot as a picture, with when it was taken. */
async function savedPicture(
  seen: BoardOptions['seen'],
  page: string,
  device: string | undefined,
  fullPage: boolean,
  edits: boolean,
) {
  if (!seen) return error('A saved copy is not available here.');
  const shown = await seen(page, device, fullPage, edits);
  if (typeof shown === 'string') return error(shown);
  return pictureReply(
    shown.png,
    seenNote(page, shown.takenAt, shown.width, shown.wanted, { fresh: shown.fresh, now: Date.now() }),
    shown.note,
  );
}

/** What people left on the board, and the names they copy from it. */
function registerReadingTools(server: McpServer, store: EditStore, { names, boardNotes }: BoardOptions) {
  server.registerTool(
    'get_board_notes',
    {
      title: 'Read the notes, documents and lines on the board',
      description:
        'The notes people left on the canvas (bold **marked**; "over" is the screen one is laid on), the headings ' +
        'labelling its rows and regions (add_heading), the documents ' +
        'on it by slug and title (read one with read_doc), and the lines connecting notes, documents and screens, ' +
        'with their labels. An end with "element" starts from, or points at, that element of the screen\'s page: a ' +
        'line from a button to a screen says the button leads there. Read-only. Needs a canvas tab to have been open since the canvas started.',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const board = boardNotes();
      if (!board)
        return text({
          notes: [],
          headings: [],
          docs: [],
          lines: [],
          note: NO_TAB,
        });
      return text({ ...board, note: COMMENTS_NOTE });
    },
  );

  server.registerTool(
    'resolve_name',
    {
      title: 'Resolve a canvas name',
      description:
        'Turn a name the user copied from the canvas (e.g. "Recent orders · /orders · Tablet") into what it points at: ' +
        'a screen (page and device) or an element (selector, text, page) and any edit on it. Use it when the user ' +
        'pastes such a name. Returns close candidates when there is no exact match.',
      inputSchema: { name: z.string().min(1).max(500).describe('The name as the user pasted it.') },
      annotations: { readOnlyHint: true },
    },
    async ({ name }) => {
      const found = resolveName(names(), name);
      if ('match' in found) {
        const m = found.match;
        const edit = m.editId ? store.get(m.editId) : undefined;
        return text({ ...m, edit: edit ?? null });
      }
      if (!found.candidates.length) {
        return error(
          `Nothing on the canvas is called "${name}". The canvas may have been reloaded; ask the user to copy the name again.`,
        );
      }
      return text({ exact: false, candidates: found.candidates });
    },
  );
}

function registerVariantTool(server: McpServer, { propose }: BoardOptions) {
  server.registerTool(
    'propose_variant',
    {
      title: 'Propose a variant in the canvas',
      description:
        'Show the user another version of a screen to compare, for requests like "show me two options". Adds a named ' +
        'variant next to the screen, starting from what that screen shows now, with your changes previewed in it. ' +
        'Nothing changes in source: the user compares, picks a version and sends it; you then get the chosen edits ' +
        'from get_pending_edits. Call it once per option. To answer a comment thread with a preview, use suggest_edits: ' +
        'it keeps the preview and the reply on the thread.',
      inputSchema: {
        screen: z
          .string()
          .min(1)
          .max(500)
          .describe(
            'The screen: a name the user copied (e.g. "Dashboard · /orders · Laptop") or a page path ("/orders").',
          ),
        name: z.string().min(1).max(60).describe('A short name for this option, e.g. "Roomy" or "Compact".'),
        changes: z
          .array(
            z.object({
              selector: z.string().min(1).max(1000).describe('The element: a selector from an edit or resolve_name.'),
              prop: z.enum(STYLE_PROPS).describe('The CSS property.'),
              value: z.string().min(1).max(100).describe('The new CSS value, e.g. "16px" or "600".'),
              breakpoint: z
                .enum(DEVICE_NAMES)
                .optional()
                .describe(
                  "Only at this device's width range. Leave it out unless the user asked for a change at one screen " +
                    'size: the device in a copied name is just where they were looking.',
                ),
            }),
          )
          .min(1)
          .max(100),
      },
    },
    async (p) =>
      outcomeOf(await propose(p), p.changes.length, {
        proposed: p.name,
        next: 'The user sees the variant beside the screen, compares, and sends the version they want.',
      }),
  );
}

/** What's on the board: the screens, Claude's status on it, its notes, the names people copy, and variants. */
export function registerBoardTools(server: McpServer, store: EditStore, options: BoardOptions) {
  registerScreenTools(server, options);
  registerPresenceTools(server, options);
  registerReadingTools(server, store, options);
  registerVariantTool(server, options);
  registerLineTools(server, options);
  registerNoteTools(server, options);
  registerHeadingTools(server, options);
}

type BoardOptions = Required<
  Omit<
    McpOptions,
    | 'screenshot'
    | 'seen'
    | 'activity'
    | 'comments'
    | 'component'
    | 'look'
    | 'taker'
    | 'hiddenDocs'
    | 'leaveOut'
    | 'components'
    | 'suggest'
    | 'drafts'
    | 'docs'
    | 'approvals'
    | 'claim'
    | 'pictures'
    | 'who'
    | 'owner'
    | 'routes'
  >
> &
  Pick<McpOptions, 'screenshot' | 'seen' | 'routes'> & {
    /** It's a run the canvas started. */
    run: boolean;
  };
