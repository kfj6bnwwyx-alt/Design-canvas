import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MAX_STATUS } from '../../src/shared/agentStatus.ts';
import { draftFile, draftSlug } from '../../src/shared/drafts.ts';
import { resolveName } from '../../src/shared/names.ts';
import { STYLE_PROPS } from '../../src/shared/protocol.ts';
import type { EditStore } from '../edits.ts';
import { COMMENTS_NOTE } from './instructions.ts';
import { pagePath } from './pagePath.ts';
import { error, text } from './replies.ts';
import type { McpOptions } from './server.ts';

/** Which screens there are, and adding one. */
function registerScreenTools(server: McpServer, { names, addScreen, setStatus }: BoardOptions) {
  server.registerTool(
    'list_screens',
    {
      title: 'List the screens on the board',
      description:
        'The screens on the canvas, each with its name (usable with resolve_name and propose_variant), page and ' +
        'device. ready: true means someone marked the screen ready for dev: its design is signed off. draft is the ' +
        "file of a screen that isn't in the app yet.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () =>
      text(
        names()
          .filter((n) => n.kind === 'screen')
          .map(({ name, page, device, ready }) => {
            const slug = draftSlug(page);
            return { name, page, device, ...(ready && { ready }), ...(slug && { draft: draftFile(slug) }) };
          }),
      ),
  );

  server.registerTool(
    'add_screen',
    {
      title: 'Add a screen to the board',
      description:
        'Show a page of the app on the canvas, for example one you just built, at a device size and with a name. ' +
        "Doesn't change source. If a screen already shows that page at that size it reloads, takes the new name and " +
        'comes into view instead of being added twice. The page must exist on the dev server to show anything.',
      inputSchema: {
        page: pagePath().describe('The page, as a path on the app: "/checkout".'),
        name: z.string().min(1).max(60).optional().describe('What to call the screen, e.g. "Checkout".'),
        device: z
          .enum(['Mobile', 'Tablet', 'Laptop', 'Desktop'])
          .optional()
          .describe('The screen size. Laptop if left out.'),
      },
    },
    async (args) => {
      const why = addScreen(args);
      if (why) return error(why);
      setStatus({ text: `Added ${args.name ?? args.page} to the board`, page: args.page });
      return text({ ok: true, page: args.page, device: args.device ?? 'Laptop' });
    },
  );
}

/** Claude's own presence: saying what it's doing, and seeing what it did. */
function registerPresenceTools(server: McpServer, { setStatus, screenshot }: BoardOptions) {
  server.registerTool(
    'set_status',
    {
      title: 'Say what you are doing',
      description:
        'Show the user what you are working on, in a line on the canvas and a marker on the screen showing the page. ' +
        'Call it when you start each piece of work, before the slow part. It fades after a minute with no activity; ' +
        'empty text clears it.',
      inputSchema: {
        text: z.string().max(MAX_STATUS).describe('A few words, e.g. "Building the checkout page". Empty clears it.'),
        page: pagePath().optional().describe('The page you are working on: "/checkout".'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ text: status, page }) => {
      setStatus(status.trim() ? { text: status, ...(page && { page }) } : null);
      return text({ ok: true });
    },
  );

  server.registerTool(
    'screenshot_page',
    {
      title: 'See a page',
      description:
        'A picture of a page of the app at a device size, so you can check how your work looks before telling the ' +
        "user it's done. It shows what the dev server serves now: previews still waiting in the canvas aren't in " +
        'it, and it has no login, so a page behind one shows what a logged-out visitor gets.',
      inputSchema: {
        page: pagePath().describe('The page, as a path on the app: "/checkout".'),
        device: z
          .enum(['Mobile', 'Tablet', 'Laptop', 'Desktop'])
          .optional()
          .describe('The screen size. Laptop if left out.'),
        full_page: z.boolean().optional().describe('The whole scrolling page instead of the first screenful.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ page, device, full_page }) => {
      if (!screenshot) return error('Screenshots are not available.');
      setStatus({ text: 'Looking at the page', page });
      try {
        const png = await screenshot(page, device, !!full_page);
        return { content: [{ type: 'image' as const, data: png.toString('base64'), mimeType: 'image/png' }] };
      } catch (err) {
        return error((err as Error).message);
      }
    },
  );
}

/** What people left on the board, and the names they copy from it. */
function registerReadingTools(server: McpServer, store: EditStore, { names, boardNotes }: BoardOptions) {
  server.registerTool(
    'get_board_notes',
    {
      title: 'Read the notes and lines on the board',
      description:
        'The notes people left on the canvas (bold **marked**; "over" is the screen one is laid on) and the lines ' +
        'connecting notes and screens, with their labels. Read-only. Needs a canvas tab to have been open since ' +
        'the canvas started.',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const board = boardNotes();
      if (!board)
        return text({ notes: [], lines: [], note: 'No canvas tab has reported the board yet; open the canvas.' });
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
        'from get_pending_edits. Call it once per option.',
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
                .enum(['Mobile', 'Tablet', 'Laptop', 'Desktop'])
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
    async (p) => {
      const why = propose(p);
      return why
        ? error(why)
        : text({
            proposed: p.name,
            next: 'The user sees the variant beside the screen, compares, and sends the version they want.',
          });
    },
  );
}

/** What's on the board: the screens, Claude's status on it, its notes, the names people copy, and variants. */
export function registerBoardTools(server: McpServer, store: EditStore, options: BoardOptions) {
  registerScreenTools(server, options);
  registerPresenceTools(server, options);
  registerReadingTools(server, store, options);
  registerVariantTool(server, options);
}

type BoardOptions = Required<
  Omit<McpOptions, 'screenshot' | 'activity' | 'comments' | 'suggest' | 'drafts' | 'approvals'>
> &
  Pick<McpOptions, 'screenshot'>;
