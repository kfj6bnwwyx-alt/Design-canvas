import { type McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ProjectContext } from '../../src/shared/context.ts';
import type { Edit } from '../../src/shared/edit.ts';
import type { ActivityLog } from '../activity.ts';
import { whyGenerated } from '../detect/generated.ts';
import { type EditPictures, pictureUri } from '../editPictures.ts';
import type { EditStore } from '../edits.ts';
import { GUIDE_TOPICS, GUIDES, type GuideTopic } from './instructions.ts';

const resource = (uri: string, data: unknown) => ({
  contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }],
});

/** The activity log, the project's context, and the context around one edit. */
export function registerResources(
  server: McpServer,
  store: EditStore,
  context: () => Promise<ProjectContext>,
  activity: Pick<ActivityLog, 'recent'> | undefined,
  pictures?: Pick<EditPictures, 'get'>,
) {
  registerGuides(server);
  if (activity) registerActivity(server, activity);
  registerProjectContext(server, context);
  registerEditContext(server, store, context);
  if (pictures) registerEditPicture(server, pictures);
}

/** The instructions' longer half, one resource per job: Claude Code keeps only the first 4,096 characters of them. */
function registerGuides(server: McpServer) {
  for (const topic of Object.keys(GUIDES) as GuideTopic[]) {
    const { title, about } = GUIDE_TOPICS[topic];
    server.registerResource(
      `guide-${topic}`,
      `canvas://guide/${topic}`,
      {
        title: `Guide: ${title}`,
        description: `How to do this job on the canvas: ${about}.`,
        mimeType: 'text/markdown',
      },
      async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: GUIDES[topic] }] }),
    );
  }
}

function registerActivity(server: McpServer, activity: Pick<ActivityLog, 'recent'>) {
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

function registerProjectContext(server: McpServer, context: () => Promise<ProjectContext>) {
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
}

function registerEditContext(server: McpServer, store: EditStore, context: () => Promise<ProjectContext>) {
  server.registerResource(
    'edit-context',
    new ResourceTemplate('canvas://edits/{id}/context', {
      list: async () => ({
        resources: store.list().map((e) => ({ uri: `canvas://edits/${e.id}/context`, name: `Context for ${e.id}` })),
      }),
    }),
    {
      title: 'Edit context',
      description:
        'For one edit: the edit, how many similar elements the page has (and the board, where the user counted them), and likely components and tokens.',
      mimeType: 'application/json',
    },
    async (uri, { id }) => {
      const e = store.get(String(id));
      if (!e) throw new Error(`No edit with id ${id}.`);
      return resource(uri.href, editContext(e, await context()));
    },
  );
}

function registerEditPicture(server: McpServer, pictures: Pick<EditPictures, 'get'>) {
  server.registerResource(
    'edit-picture',
    new ResourceTemplate('canvas://edits/{id}/picture', { list: undefined }),
    {
      title: 'Edit picture',
      description:
        'A picture of the element an edit is about, as the page showed it when the edit was sent, before the change. Only for an edit that lists a `picture`.',
      mimeType: 'image/png',
    },
    async (_uri, { id }) => {
      const png = pictures.get(String(id));
      if (!png) throw new Error(`No picture of edit ${id}.`);
      return { contents: [{ uri: pictureUri(String(id)), mimeType: 'image/png', blob: png.toString('base64') }] };
    },
  );
}

/**
 * Where a token edit's token is declared, for the one who changes it: the files (the edit's own, else the project's),
 * the text the project's CSS declares it with now, and what the page computed it to. The edit's `from` is the page's
 * declared text when it could say; this is the project's.
 */
function tokenContext(token: NonNullable<Edit['token']>, ctx: ProjectContext) {
  return {
    name: token.name,
    // A theme's declaration is not the base one the project's text is read from: `declaredAs` is for the base only.
    ...(token.selector && { selector: token.selector }),
    ...(token.media && { media: token.media }),
    declaredIn: token.declaredIn ?? ctx.tokenFiles[token.name] ?? [],
    declaredAs: token.selector ? null : (ctx.tokens[token.name] ?? null),
    computed: token.computed ?? null,
  };
}

/** The tokens an element edit's changes use (`token`) or replace (`fromToken`), each once. */
const tokensNamedIn = (e: Edit): string[] => [
  ...new Set(e.changes.flatMap((c) => [c.token, c.fromToken].filter((n): n is string => !!n))),
];

/** The files named for one edit that look generated, each with why: where it is, and what it would be written to. */
function looksGenerated(e: Edit, ctx: ProjectContext, named: string[]): Record<string, string> {
  const found = ctx.generated ?? { folders: {}, files: {} };
  const source = e.element?.source?.replace(/(:\d+)+$/, '');
  const out: Record<string, string> = {};
  for (const file of source ? [source, ...named] : named) {
    const why = whyGenerated(found, file);
    if (why) out[file] = why;
  }
  return out;
}

/**
 * What one edit likely touches: components whose names match the element's
 * classes (`card-header` → `CardHeader`), and tokens named in its changes.
 */
export function editContext(e: Edit, ctx: ProjectContext) {
  const words = new Set(
    (e.element?.classes ?? '')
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
  if (e.token) wanted.add(e.token.name);
  const used = tokensNamedIn(e);
  for (const name of used) wanted.add(name);
  const tokens = Object.fromEntries(Object.entries(ctx.tokens).filter(([name]) => wanted.has(name)));
  const token = e.token && tokenContext(e.token, ctx);
  const changeTokens = Object.fromEntries(used.map((name) => [name, ctx.tokenFiles[name] ?? []]));
  const generated = looksGenerated(e, ctx, [
    ...(token?.declaredIn ?? []),
    ...Object.values(changeTokens).flat(),
    ...components.map((c) => c.file),
  ]);
  const folders = ctx.generated?.folders ?? {};
  return {
    edit: e,
    ...(token && { token }),
    // A build overwrites these: change what they are made from. Folders are said too, for a search that finds them.
    ...(Object.keys(generated).length > 0 && { looksGenerated: generated }),
    ...(Object.keys(folders).length > 0 && { generatedFolders: folders }),
    similarElements: e.element?.similar ?? 1,
    // What Show similar counted over every page on the board, where the person had it look.
    similarOnBoard: e.similar ?? null,
    sharedComponentLikely: (e.element?.similar ?? 1) > 1 || (e.similar?.count ?? 1) > 1,
    components,
    tokens,
    // Where each token a change uses or replaces is declared, for writing the token rather than its value.
    changeTokens,
    breakpoints: ctx.breakpoints,
    docs: ctx.docs,
  };
}
