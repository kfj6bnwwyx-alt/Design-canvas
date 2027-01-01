import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { AgentStatus } from '../../src/shared/agentStatus.ts';
import { MAX_ADDS, type OptionComponent, parseAdds } from '../../src/shared/componentOptions.ts';
import { DEVICE_NAMES } from '../../src/shared/devices.ts';
import { draftFile, draftPage, draftSlug, MAX_DRAFT, optionSlug, slugify } from '../../src/shared/drafts.ts';
import type { NamedThing } from '../../src/shared/names.ts';
import type { ScreenRequest } from '../../src/shared/proposal.ts';
import { CLAIMED } from '../claude/approvals.ts';
import type { Refusable } from '../claudeOnCanvas.ts';
import type { RoutePages } from '../detect/routes.ts';
import { MAX_ELEMENT_HTML, MAX_SWAP_CSS } from '../draftFromPage.ts';
import type { DraftFiles, Promoted } from '../drafts.ts';
import { judgeRoute, whyNotRoute } from '../routeVerdict.ts';
import type { SnapshotFiles } from '../snapshots.ts';
import { draftSource, type PageSources } from './draftSource.ts';
import { catchAllNote } from './pageCheck.ts';
import { pagePath, pageToLoad } from './pagePath.ts';
import { error, text } from './replies.ts';
import { screenHeight } from './screenHeight.ts';

export interface DraftOptions {
  drafts: DraftFiles;
  /** What pages last showed, which an element is swapped into. */
  snapshots: Pick<SnapshotFiles, 'on' | 'lastSeen'>;
  addScreen: (r: ScreenRequest) => Promise<Refusable>;
  noApp: boolean;
  /** A page as the app serves it, to swap an element into where there's no saved copy. */
  readPage: PageSources['readPage'];
  /** The pages the board's screens show, so a removed screen's draft is kept before it's drawn over. */
  boardPages: () => string[];
  /** Whether the app answers every path, so that serving the built page proves nothing. */
  catchAll: () => Promise<boolean>;
  /** The pages the project's sitemap, route files and router name, for an app that answers every path. */
  routes?: () => Promise<RoutePages>;
  /** Why this page may not be loaded, or null (knownPages.ts). */
  whyNotKnown: (page: string) => Promise<string | null>;
  /** The shell's current names, whose screens say which pages the board already shows. */
  names?: () => NamedThing[];
  /** Swap a draft for a built page on the board: where its file is kept, or why it couldn't be done. */
  promote: (slug: string, page: string) => Promise<Promoted>;
  setStatus: (status: AgentStatus | null) => void;
  /** It's a run the canvas started. */
  run: boolean;
  /** Makes a draft's file the caller's own; false when another run going is drawing it (fileClaims.ts). */
  claim: (file: string) => boolean;
  /** Has an open screen of a page say how it looks now; false where none could. */
  fresh?: PageSources['fresh'];
  /** The component this run was asked for options of: what it draws as options are of it. */
  component?: OptionComponent;
}

/** The file a draft goes in: the one it replaces, one named for what it's an option of, or one named for itself. */
function slugForDraft({ name, replaces, option_of }: { name: string; replaces?: string; option_of?: string }) {
  if (replaces && !draftSlug(replaces))
    return { error: `${replaces} isn't a draft. Drafts are under /__canvas-draft/.` };
  const slug = (replaces && draftSlug(replaces)) || (option_of ? optionSlug(option_of, name) : slugify(name));
  return slug || { error: `Can't make a file name from "${name}". Use one with some letters or digits.` };
}

/** Screens that don't exist in the app yet: drawing one, and swapping it for the real page once that's built. */
export function registerDraftTools(server: McpServer, options: DraftOptions) {
  registerDraftScreen(server, options);
  registerPromoteDraft(server, options);
}

const draftScreenSchema = (run: boolean) => ({
  name: z.string().min(1).max(60).describe('What to call the screen, e.g. "Checkout". It names the file, too.'),
  html: z
    .string()
    .min(1)
    .max(MAX_DRAFT)
    .optional()
    .describe('The whole page, from <!doctype html> on. Or give from_page, selector and element_html instead.'),
  from_page: pageToLoad(run)
    .optional()
    .describe(
      'To change one element of a page without sending the page: the page, like "/pricing". It\'s made from the page as the canvas last saw it (or, with no saved copy, as the app serves it, with no scripts run), or from a draft\'s file. Use it with selector and element_html, in place of html.',
    ),
  selector: z
    .string()
    .min(1)
    .max(1000)
    .optional()
    .describe(
      'With from_page: the one element to replace, as the canvas names it: tag.class, #id, :nth-of-type(n), joined by > . It must match exactly one element.',
    ),
  element_html: z
    .string()
    .max(MAX_ELEMENT_HTML)
    .optional()
    .describe('With from_page: the new outer HTML for that element (it may be several elements, or none).'),
  css: z
    .string()
    .max(MAX_SWAP_CSS)
    .optional()
    .describe('With from_page: rules added in a <style> for the new element.'),
  device: z.enum(DEVICE_NAMES).optional().describe('The screen size. Laptop if left out.'),
  height: screenHeight(),
  replaces: z
    .string()
    .max(2048)
    .optional()
    .describe('Rewrite this draft, whatever name you give it: its page, like "/__canvas-draft/checkout".'),
  option_of: pagePath()
    .optional()
    .describe(
      'This is one of several options for that page, to choose between. The canvas shows it beside the screen with a way to pick it.',
    ),
  adds: z
    .array(z.string().min(1).max(100))
    .max(MAX_ADDS)
    .optional()
    .describe(
      'For an option of a component: the props or slots it needs that the component does not have, like ["icon"]. The person is told before they pick. Rewriting an option (replaces), say them again as they are now, [] for none; left out, they stay as they were.',
    ),
});

type DraftScreenInput = z.infer<z.ZodObject<ReturnType<typeof draftScreenSchema>>>;

/** For a new draft whose name another run has: the name is what they have in common, not the work. */
const NAME_TAKEN =
  'Another request from the canvas is drawing a draft of this name right now. If yours is another screen, give it another name. If you meant that draft, leave it and say so in your reply.';

const UPDATED = "The draft's screen on the board was updated, and no screen was added.";

/** What an option is of and adds. One that is rewritten may say what it adds now without what it is of. */
const optionFacts = (
  { option_of, adds }: Pick<DraftScreenInput, 'option_of' | 'adds'>,
  component: OptionComponent | undefined,
) => ({
  ...(adds && { adds: parseAdds(adds) }),
  ...(option_of && { optionOf: option_of, ...(component && { component }) }),
});

/** Write the draft, put it on the board, and say what happened. */
async function draftScreen(
  o: DraftOptions,
  { name, html, from_page, selector, element_html, css, device, height, replaces, option_of, adds }: DraftScreenInput,
) {
  const { drafts, snapshots, addScreen, boardPages, noApp, readPage, whyNotKnown, setStatus, claim } = o;
  const slug = slugForDraft({ name, replaces, option_of });
  if (typeof slug !== 'string') return error(slug.error);
  const source = await draftSource(
    { html, from_page, selector, element_html, css, device },
    {
      keepsSnapshots: snapshots.on,
      lastSeen: (page, width) => snapshots.lastSeen(page, width),
      noApp,
      fresh: o.fresh,
      readPage: async (page) => {
        const unknown = await whyNotKnown(page);
        return unknown ? { error: unknown } : readPage(page);
      },
      readDraft: (s) => drafts.read(s),
    },
  );
  if ('error' in source) return error(source.error);
  if (!claim(draftFile(slug))) return error(replaces ? CLAIMED : NAME_TAKEN);
  const keptOld = await drafts.keepUnshown(slug, source.html, boardPages());
  const file = await drafts.write(slug, source.html);
  const page = draftPage(slug);
  const said = await addScreen({
    page,
    name,
    ...(device ? { device } : { anySize: true }),
    ...(height !== undefined && { height }),
    ...optionFacts({ option_of, adds }, o.component),
  });
  const why = typeof said === 'string' ? said : null;
  // It's saved either way, and goes on the board by calling this again once the canvas is open.
  const extra = {
    ...(source.from && { madeFrom: source.from }),
    ...(source.note && { notAllRead: source.note }),
    ...(keptOld && { keptOld }),
  };
  if (why) return text({ ok: true, file, page, shown: false, why, ...extra });
  setStatus({ text: `Drew ${name}`, page });
  const updated = typeof said === 'object' && said?.existed;
  return text({ ok: true, file, page, shown: true, ...(updated && { updated: true, note: UPDATED }), ...extra });
}

function registerDraftScreen(server: McpServer, options: DraftOptions) {
  server.registerTool(
    'draft_screen',
    {
      title: 'Draft a screen that is not in the app yet',
      description:
        'Draw a new screen on the canvas from HTML, without touching source or needing the app to run: for ideas, ' +
        'and for trying a page before building it. It shows a look, not behaviour: no script in it runs. The HTML goes in .canvas/drafts and shows as a screen people can ' +
        'comment on and edit. Calling it again with the same name replaces that draft and reloads it: with no device ' +
        'it stays on the screen it has, whatever its size (the reply says updated: true); call it with another device ' +
        'to show it at another size too. Write one self-contained page: it can only load from the app and ' +
        'Google Fonts, so put images inline. To look like the app, link its stylesheets by path, which only load while ' +
        'the app runs, or copy its tokens from canvas://context.',
      inputSchema: draftScreenSchema(options.run),
    },
    async (input) => draftScreen(options, input),
  );
}

/** The pages the board's screens show, an option's page included: an option is a screen of the page it is for. */
function shownPages(named: NamedThing[]): string[] {
  return named.filter((n) => n.kind === 'screen').map((n) => n.page);
}

/** Why these two can't be a draft and the page built from it. */
function whyNotPair(slug: string | null, draft: string, page: string): string | null {
  if (!slug) return `${draft} isn't a draft. Drafts are on pages under /__canvas-draft/.`;
  return draftSlug(page) ? `${page} is a draft. Give the page you built in the app.` : null;
}

function registerPromoteDraft(
  server: McpServer,
  { promote, catchAll, routes, whyNotKnown, names, setStatus, run, claim }: DraftOptions,
) {
  const swap = async (slug: string, page: string): Promise<Promoted> =>
    claim(draftFile(slug)) ? promote(slug, page) : { why: CLAIMED };
  server.registerTool(
    'promote_draft',
    {
      title: 'Swap a draft for the page you built',
      description:
        "Once a draft's page is built in source and served by the app, put the real page where the draft was: its " +
        'screens keep their place and name, its comment threads move to the new page, and the draft file is moved to .canvas/drafts/.removed/ (`kept` in ' +
        'the reply), never deleted. It waits for the open board to say it swapped; if none does, nothing is changed. ' +
        'An app that answers every path (a single-page app) serves any page, so the page is checked against the ' +
        'routes the project names (its route files and router; a sitemap is often partial, so it never counts ' +
        'against a page). A page the board already shows, and /, are always taken as real. If the routes were read and ' +
        "don't include the page, nothing is swapped and the reply names the close ones: fix the path, or pass force: true when the page " +
        "is real and the routes don't show it. When the routes couldn't be read, or one with a param could match, " +
        'it swaps and the reply carries a note saying to check the page with screenshot_page.',
      inputSchema: {
        draft: z
          .string()
          .min(1)
          .max(2048)
          .describe('The draft\'s page, as list_screens shows it: "/__canvas-draft/checkout".'),
        page: pageToLoad(run).describe('The built page: "/checkout".'),
        force: z
          .boolean()
          .optional()
          .describe(
            "Swap even though the project's routes don't include the page. Only when the page really is there and those routes don't show it (a route made in a way they can't read); not to get past a typo.",
          ),
      },
    },
    async ({ draft, page, force }) => {
      const slug = draftSlug(draft);
      const refused = whyNotPair(slug, draft, page) ?? (await whyNotKnown(page));
      // It asks the app for the page, so a run is held to the pages it may load here too.
      if (!slug || refused) return error(refused ?? '');
      const spa = await catchAll();
      const verdict =
        spa && routes
          ? judgeRoute(
              page,
              await routes().catch(() => ({ paths: [], dynamic: false, read: false })),
              shownPages(names?.() ?? []),
            )
          : null;
      if (verdict?.kind === 'missing' && !force) return error(whyNotRoute(page, verdict.near));
      const done = await swap(slug, page);
      if ('why' in done) return error(done.why);
      setStatus({ text: `Swapped the draft for ${page}`, page });
      // A page the project's routes name needs no check; any other the app answers for may be nothing.
      return text({
        ok: true,
        page,
        kept: done.kept,
        ...(spa && verdict?.kind !== 'known' && { note: catchAllNote(`${page} exists`) }),
      });
    },
  );
}
