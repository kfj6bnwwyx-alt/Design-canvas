import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { AgentStatus } from '../../src/shared/agentStatus.ts';
import { draftPage, draftSlug, optionSlug, slugify } from '../../src/shared/drafts.ts';
import type { ScreenRequest } from '../../src/shared/proposal.ts';
import type { DraftFiles } from '../drafts.ts';
import { error, text } from './replies.ts';

/** The most HTML one draft may hold: a page, not a place to keep images. */
const MAX_DRAFT = 900_000;

export interface DraftOptions {
  drafts: DraftFiles;
  addScreen: (r: ScreenRequest) => string | null;
  /** Swap a draft for a built page on the board; returns why it couldn't, or null. */
  promote: (slug: string, page: string) => Promise<string | null>;
  setStatus: (status: AgentStatus | null) => void;
}

/** Screens that don't exist in the app yet: drawing one, and swapping it for the real page once that's built. */
export function registerDraftTools(server: McpServer, { drafts, addScreen, promote, setStatus }: DraftOptions) {
  server.registerTool(
    'draft_screen',
    {
      title: 'Draft a screen that is not in the app yet',
      description:
        'Draw a new screen on the canvas from HTML, without touching source or needing the app to run: for ideas, ' +
        'and for trying a page before building it. The HTML goes in .canvas/drafts and shows as a screen people can ' +
        'comment on and edit. Calling it again with the same name replaces that draft and reloads it; call it with ' +
        'another device to show it at another size. Write one self-contained page. To look like the app, link its ' +
        'stylesheets by path, which only load while the app runs, or copy its tokens from canvas://context.',
      inputSchema: {
        name: z.string().min(1).max(60).describe('What to call the screen, e.g. "Checkout". It names the file, too.'),
        html: z.string().min(1).max(MAX_DRAFT).describe('The whole page, from <!doctype html> on.'),
        device: z
          .enum(['Mobile', 'Tablet', 'Laptop', 'Desktop'])
          .optional()
          .describe('The screen size. Laptop if left out.'),
        replaces: z
          .string()
          .max(2048)
          .optional()
          .describe('Rewrite this draft, whatever name you give it: its page, like "/__canvas-draft/checkout".'),
        option_of: z
          .string()
          .max(2048)
          .regex(/^\/(?!\/)/, 'A path on the app, starting with a single /')
          .optional()
          .describe(
            'This is one of several options for that page, to choose between. The canvas shows it beside the screen with a way to pick it.',
          ),
      },
    },
    async ({ name, html, device, replaces, option_of }) => {
      if (replaces && !draftSlug(replaces))
        return error(`${replaces} isn't a draft. Drafts are under /__canvas-draft/.`);
      const slug = (replaces && draftSlug(replaces)) || (option_of ? optionSlug(option_of, name) : slugify(name));
      if (!slug) return error(`Can't make a file name from "${name}". Use one with some letters or digits.`);
      const file = await drafts.write(slug, html);
      const page = draftPage(slug);
      const why = addScreen({ page, name, ...(device && { device }), ...(option_of && { optionOf: option_of }) });
      // It's saved either way, and goes on the board by calling this again once the canvas is open.
      if (why) return text({ ok: true, file, page, shown: false, why });
      setStatus({ text: `Drew ${name}`, page });
      return text({ ok: true, file, page, shown: true });
    },
  );

  server.registerTool(
    'promote_draft',
    {
      title: 'Swap a draft for the page you built',
      description:
        "Once a draft's page is built in source and served by the app, put the real page where the draft was: its " +
        'screens keep their place and name, its comment threads move to the new page, and the draft file is removed.',
      inputSchema: {
        draft: z
          .string()
          .min(1)
          .max(2048)
          .describe('The draft\'s page, as list_screens shows it: "/__canvas-draft/checkout".'),
        page: z
          .string()
          .min(1)
          .max(2048)
          .regex(/^\/(?!\/)/, 'A path on the app, starting with a single /')
          .describe('The built page: "/checkout".'),
      },
    },
    async ({ draft, page }) => {
      const slug = draftSlug(draft);
      if (!slug) return error(`${draft} isn't a draft. Drafts are on pages under /__canvas-draft/.`);
      if (draftSlug(page)) return error(`${page} is a draft. Give the page you built in the app.`);
      const why = await promote(slug, page);
      if (why) return error(why);
      setStatus({ text: `Swapped the draft for ${page}`, page });
      return text({ ok: true, page });
    },
  );
}
