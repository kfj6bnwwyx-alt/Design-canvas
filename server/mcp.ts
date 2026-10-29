import type http from 'node:http';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import type { ProjectContext } from '../src/shared/context.ts';
import type { Edit } from '../src/shared/edit.ts';
import { type NamedThing, resolveName } from '../src/shared/names.ts';
import type { Proposal } from '../src/shared/proposal.ts';
import { STYLE_PROPS } from '../src/shared/protocol.ts';
import { type ActivityLog, CLAUDE } from './activity.ts';
import type { EditStore } from './edits.ts';
import { json, localHost } from './http.ts';

export const MCP_PATH = '/__canvas/mcp';

const INSTRUCTIONS = `The canvas is a visual editor running in front of this project's dev server. The user tweaks
spacing and type on live elements there, then presses "Send to Claude". Your job is to apply those edits to source.

0. Once per session, read the resource canvas://context: the project's breakpoints, design tokens, a component
   index (name → file) and its convention docs (read those docs before editing). canvas://edits/{id}/context adds,
   for one edit, how many similar elements the page has and which components and tokens it likely involves.
1. Call get_pending_edits.
2. For each edit, find the element in source: use element.source (file:line) when set, else search for its
   classes, text and the html snippet; element.page is the route it was on.
3. Apply each change. With a CSS framework (edit.css is "tailwind" or "bootstrap"), "from" is the class that sets
   the property today and "to" is the class to use instead: "py-3 → pt-4" means keep py-3's bottom and override the
   top (rewrite as "pt-4 pb-3" or add pt-4, whichever fits the code). Classes with a prefix such as md:max-xl: apply
   only to that screen range. Without a framework, "from" and "to" are CSS values. offScale: true means the user
   typed a value off the design scale on purpose; keep it unless the project's conventions forbid arbitrary values.
4. If the element is rendered from a shared component, change the component unless that would clearly affect
   other places the user didn't mean to change; say which you chose in the note.
5. Call mark_applied(id, note) with the file:line you changed, or mark_failed(id, reason) if you couldn't.
   The canvas then re-measures the element in the running app and marks the edit verified, or failed with the
   difference, so report honestly.

When the user asks to see options ("show me a roomier and a tighter version"), call propose_variant once per option
instead of editing source; they pick one in the canvas and it comes back through get_pending_edits.

When the user pastes a name like "Recent orders · /orders · Tablet", call resolve_name to see what it points at.`;

/** What `get_pending_edits` returns for one edit: the payload without its status bookkeeping. */
function forClaude(e: Edit) {
  const { status: _s, reason: _r, note: _n, ...rest } = e;
  return rest;
}

/** A fresh MCP server over the shared edit store (the transport is stateless: one per request). */
export function createMcpServer(
  store: EditStore,
  context: () => Promise<ProjectContext>,
  names: () => NamedThing[] = () => [],
  /** Show a variant in the canvas; returns why it couldn't, or null. */
  propose: (p: Proposal) => string | null = () => 'Proposals are not available.',
  activity?: ActivityLog,
): McpServer {
  const server = new McpServer({ name: 'canvas', version: '0.1.0' }, { instructions: INSTRUCTIONS });
  const text = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] });
  const error = (message: string) => ({ content: [{ type: 'text' as const, text: message }], isError: true });

  server.registerTool(
    'get_pending_edits',
    {
      title: 'Get pending canvas edits',
      description:
        'The visual edits the user sent from the canvas that are waiting to be applied to source, with the element ' +
        'each one targets and its changes (from → to). Empty when nothing is waiting.',
      annotations: { readOnlyHint: true },
    },
    async () => text({ edits: store.pending().map(forClaude) }),
  );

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
      const result = store.setStatus(id, 'applied', note, CLAUDE);
      return typeof result === 'string' ? error(result) : text({ id, status: result.status });
    },
  );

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
      const result = store.setStatus(id, 'failed', reason, CLAUDE);
      return typeof result === 'string' ? error(result) : text({ id, status: result.status });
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

  const resource = (uri: string, data: unknown) => ({
    contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }],
  });

  if (activity) {
    server.registerResource(
      'activity',
      'canvas://activity',
      {
        title: 'Activity',
        description:
          'Recent history, oldest first: who sent, applied, verified, failed or withdrew each edit (with notes), and who commented on, replied to, resolved or deleted each comment thread.',
        mimeType: 'application/json',
      },
      async (uri) => resource(uri.href, activity.recent(100)),
    );
  }

  server.registerResource(
    'project-context',
    'canvas://context',
    {
      title: 'Project context',
      description:
        "The project's framework, CSS framework and scale, breakpoints, design tokens, component index and convention docs.",
      mimeType: 'application/json',
    },
    async (uri) => resource(uri.href, await context()),
  );

  server.registerResource(
    'edit-context',
    new ResourceTemplate('canvas://edits/{id}/context', {
      list: async () => ({
        resources: store.list().map((e) => ({ uri: `canvas://edits/${e.id}/context`, name: `Context for ${e.id}` })),
      }),
    }),
    {
      title: 'Edit context',
      description: 'For one edit: the edit, how many similar elements the page has, and likely components and tokens.',
      mimeType: 'application/json',
    },
    async (uri, { id }) => {
      const e = store.get(String(id));
      if (!e) throw new Error(`No edit with id ${id}.`);
      return resource(uri.href, editContext(e, await context()));
    },
  );

  return server;
}

/**
 * What one edit likely touches: components whose names match the element's
 * classes (`card-header` → `CardHeader`), and tokens named in its changes.
 */
export function editContext(e: Edit, ctx: ProjectContext) {
  const words = new Set(
    e.element.classes
      .split(/\s+/)
      .map((c) => c.replace(/[^a-z0-9]/gi, '').toLowerCase())
      .filter((c) => c.length > 2),
  );
  const components = ctx.components.filter((c) => words.has(c.name.toLowerCase()));
  // The theme variables behind each class, Tailwind 4 style: text-base → --text-base, pt-4 → --spacing.
  const wanted = new Set(
    e.changes
      .flatMap((c) => [c.from, c.to])
      .map((v) => v.replace(/^.*:/, '').replace(/^-/, ''))
      .flatMap((cls) => {
        const m = /^(text|font|leading)-([\w.]+)$/.exec(cls);
        if (m) return [`--${m[1] === 'font' ? 'font-weight' : m[1]}-${m[2]}`];
        return /^(p|m|gap)[trblxyse]?-[\d.]+$/.test(cls) ? ['--spacing'] : [];
      }),
  );
  const tokens = Object.fromEntries(Object.entries(ctx.tokens).filter(([name]) => wanted.has(name)));
  return {
    edit: e,
    similarElements: e.element.similar ?? 1,
    sharedComponentLikely: (e.element.similar ?? 1) > 1,
    components,
    tokens,
    breakpoints: ctx.breakpoints,
    docs: ctx.docs,
  };
}

/** `POST /__canvas/mcp`: MCP over streamable HTTP, for `claude mcp add --transport http canvas <url>`. */
export function mcpHandler(
  store: EditStore,
  context: () => Promise<ProjectContext>,
  names: () => NamedThing[] = () => [],
  propose?: (p: Proposal) => string | null,
  activity?: ActivityLog,
) {
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    // Local clients only, and never a browser: MCP clients send no Origin, while any page (another
    // site, or the proxied app's own scripts on this origin) does. No DNS-rebound hostnames either.
    if (!localHost(req) || req.headers.origin !== undefined) return json(res, { error: 'forbidden' }, 403);
    const server = createMcpServer(store, context, names, propose, activity);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  };
}
