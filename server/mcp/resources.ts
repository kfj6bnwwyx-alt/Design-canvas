import { type McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ElementAsked, Owner } from '../../src/shared/components.ts';
import type { ProjectContext } from '../../src/shared/context.ts';
import { draftSlug } from '../../src/shared/drafts.ts';
import type { Edit } from '../../src/shared/edit.ts';
import { componentsFor, generatedAmong } from '../../src/shared/looksGenerated.ts';
import { PRIVATE_NOTE } from '../../src/shared/privacy.ts';
import { parseSourcePlace } from '../../src/shared/sourcePlace.ts';
import { type Story, storyId } from '../../src/shared/stories.ts';
import type { ActivityLog } from '../activity.ts';
import { eventForClaude } from '../comments/outside.ts';
import { type EditPictures, pictureUri } from '../editPictures.ts';
import type { EditStore } from '../edits.ts';
import { isPrivate, quietEdit } from '../privateElement.ts';
import { type LeaveOut, NOTHING } from './editTools.ts';
import { GUIDE_TOPICS, GUIDES, type GuideTopic } from './instructions.ts';
import { storiesSoon, storyOn } from './storyTools.ts';

/** As long as an edit's context waits for the Storybook's index before going without its story. */
const STORY_PATIENCE = 2000;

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
  stories: () => Promise<Story[]> = async () => [],
  owner?: (el: ElementAsked) => Promise<Owner>,
  leaveOut: LeaveOut = NOTHING,
) {
  registerGuides(server);
  if (activity) registerActivity(server, activity);
  registerProjectContext(server, context);
  registerEditContext(server, store, context, stories, leaveOut, owner);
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
    async (uri) => resource(uri.href, activity.recent(100).map(eventForClaude)),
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

/** Where the edit's element is written, or null where that isn't known. A draft's elements are in no source file. */
export const ownerFor = async ({ element }: Edit, owner?: (el: ElementAsked) => Promise<Owner>) => {
  if (!element || !owner || draftSlug(element.page) !== null) return null;
  const { classes, html, text, source = null } = element;
  return owner({ classes, html, text, source }).catch(() => null);
};

/** The stories, asked for only where the edit is on a story's page. */
const storiesFor = async (e: Edit, stories: () => Promise<Story[]>) =>
  e.element && storyId(e.element.page) !== null ? await storiesSoon(stories, STORY_PATIENCE) : [];

function registerEditContext(
  server: McpServer,
  store: EditStore,
  context: () => Promise<ProjectContext>,
  stories: () => Promise<Story[]>,
  leaveOut: LeaveOut,
  owner?: (el: ElementAsked) => Promise<Owner>,
) {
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
      const [ctx, on, found] = await Promise.all([context(), storiesFor(e, stories), ownerFor(e, owner)]);
      return resource(uri.href, editContext(e, ctx, on, found, leaveOut()));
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
    // The project doesn't have it: it is to be added.
    ...(token.added && { added: true }),
    declaredIn: token.declaredIn ?? ctx.tokenFiles[token.name] ?? [],
    declaredAs: token.selector ? null : (ctx.tokens[token.name] ?? null),
    computed: token.computed ?? null,
  };
}

/** The edit as Claude is given it, with why something in it is in blocks when it is. */
function editSaid(e: Edit, leaveOut: readonly string[]) {
  const edit = quietEdit(e, leaveOut);
  return { edit, ...(isPrivate(edit.element) && { private: PRIVATE_NOTE }) };
}

/** The tokens an element edit's changes use (`token`) or replace (`fromToken`), each once. */
const tokensNamedIn = (e: Edit): string[] => [
  ...new Set(e.changes.flatMap((c) => [c.token, c.fromToken].filter((n): n is string => !!n))),
];

const HINT = 'Said by the page, so a hint: open it, and confirm it by the element’s tag, classes and text.';

/** Where the page says the element, or the nearest one around it that says, is written; null where it doesn't. */
function sourceHint({ element }: Edit) {
  const own = parseSourcePlace(element?.source);
  const place = own ?? parseSourcePlace(element?.sourceWithin);
  return place && { ...place, of: own ? 'the element' : 'the nearest element around it that says', note: HINT };
}

/** Where the element is written, when that is certain; `components` is only a guess by name, and says so. */
const componentsSaid = (
  component: ReturnType<typeof componentIn>,
  guessed: ProjectContext['components'],
  changed: ReturnType<typeof componentChanged>,
) => ({
  ...(component && { component }),
  ...(changed && { componentChanged: changed }),
  components: guessed.map((c) => ({ ...c, guessed: true })),
});

const componentFiles = (component: { file: string } | null, guessed: { file: string }[]): string[] => [
  ...guessed.map((c) => c.file),
  ...(component ? [component.file] : []),
];

/** The component an edit's element is written in, when that is certain. */
function componentIn(owner: Owner | null) {
  if (owner?.kind !== 'component') return null;
  const { name, file, declaredAt, uses } = owner;
  return { name, file, line: declaredAt, uses };
}

const CHANGED =
  'The canvas no longer finds the element where the edit says its component was when it was made. Open both and go by the source; the reach the user chose still stands.';

/** How the component the edit was made in differs from where the source has the element now; null where it doesn't. */
function componentChanged({ componentReach: made }: Edit, owner: Owner | null) {
  if (!made || !owner) return null;
  if (owner.kind === 'component' && owner.name === made.name && owner.file === made.file) return null;
  const was = { name: made.name, file: made.file, line: made.line };
  const page = owner.kind === 'page' ? { file: owner.file, line: owner.line } : null;
  return { was, now: componentIn(owner) ?? page, note: CHANGED };
}

/**
 * What one edit likely touches: components whose names match the element's
 * classes (`card-header` → `CardHeader`), and tokens named in its changes.
 */
export function editContext(
  e: Edit,
  ctx: ProjectContext,
  stories: Story[] = [],
  owner: Owner | null = null,
  leaveOut: readonly string[] = [],
) {
  const component = componentIn(owner);
  const components = componentsFor(e, ctx.components);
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
  const generated = generatedAmong(e, ctx.generated, [
    ...(token?.declaredIn ?? []),
    ...Object.values(changeTokens).flat(),
    ...componentFiles(component, components),
  ]);
  const folders = ctx.generated?.folders ?? {};
  const hint = sourceHint(e);
  return {
    ...editSaid(e, leaveOut),
    ...(token && { token }),
    ...(hint && { sourceHint: hint }),
    // The Storybook story its page is, with the files of the component it shows.
    ...storyOn(e.element?.page, stories),
    // A build overwrites these: change what they are made from. Folders are said too, for a search that finds them.
    ...(Object.keys(generated).length > 0 && { looksGenerated: generated }),
    ...(Object.keys(folders).length > 0 && { generatedFolders: folders }),
    // The param route its page is one address of, where the project's code names one.
    ...(e.element?.route && { route: e.element.route }),
    similarElements: e.element?.similar ?? 1,
    // What Show similar counted over every page on the board, where the person had it look.
    similarOnBoard: e.similar ?? null,
    sharedComponentLikely: (e.element?.similar ?? 1) > 1 || (e.similar?.count ?? 1) > 1,
    ...componentsSaid(component, components, componentChanged(e, owner)),
    tokens,
    // Where each token a change uses or replaces is declared, for writing the token rather than its value.
    changeTokens,
    breakpoints: ctx.breakpoints,
    docs: ctx.docs,
  };
}
