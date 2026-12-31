import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { componentKey, type Story, storyId, storyPath } from '../../src/shared/stories.ts';
import { plural } from '../../src/shared/text.ts';
import { text } from './replies.ts';

/** The most states one list gives: a Storybook may have two thousand, more than a reply should be. */
export const MAX_LISTED = 200;

/** The most states of a component a refusal names. */
const MAX_NAMED = 20;

const NONE =
  "No stories were found: the app the canvas shows may not be a Storybook, or it hasn't finished starting. In a " +
  'Storybook that has just started, call again. Stories are only read from a Storybook running on this machine.';

const unread = (why: string) =>
  `The app the canvas shows couldn't be asked for its stories (${why}). That doesn't mean it has none. Call again.`;

/** A run may not load a page with a query (pagePath.ts), which every story's page has. */
const FOR_RUN =
  "A run on the board can't add or picture a story's page, since it has a ?. Don't strip the query: /iframe.html " +
  'alone shows an empty frame. The user can add stories with "Component states…" in the Add menu.';

interface ListedComponent {
  component: string;
  /** The stories file, from the project's folder. */
  file?: string;
  states: { name: string; page: string }[];
}

const componentOf = (id: string) => componentKey(storyPath(id));

function byComponent(stories: Story[]): ListedComponent[] {
  const groups = new Map<string | null, ListedComponent>();
  for (const { id, title, name, file } of stories) {
    const key = componentOf(id);
    const group = groups.get(key) ?? { component: title, ...(file && { file }), states: [] };
    groups.set(key, group);
    group.states.push({ name, page: storyPath(id) });
  }
  return [...groups.values()];
}

const hasWords = (query: string) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return ({ title, name }: Story) => words.every((w) => `${title} ${name}`.toLowerCase().includes(w));
};

/** The states asked for, grouped, and what there is to say about the list. */
function stateList(stories: Story[], query: string): { components: ListedComponent[]; note?: string } {
  if (!stories.length) return { components: [], note: NONE };
  const found = stories.filter(hasWords(query));
  if (!found.length) return { components: [], note: 'No story has those words in its component or state name.' };
  const components = byComponent(found.slice(0, MAX_LISTED));
  const more = found.length - MAX_LISTED;
  if (more <= 0) return { components };
  return { components, note: `There are ${plural(more, 'more state')}: give query to find them.` };
}

/** The reply of `list_stories`: the components, or with a note when that isn't all there is to say. */
export function listedStories(stories: Story[], query = '', run = false) {
  const { components, note } = stateList(stories, query);
  const said = [note, run && FOR_RUN].filter(Boolean).join(' ');
  return said ? { components, note: said } : components;
}

/**
 * Why a story's page can't be added, or null when it can: it's listed, the page isn't a story's, or nothing is listed,
 * which proves nothing.
 */
export function whyStoryMissing(page: string, stories: Story[]): string | null {
  const id = storyId(page);
  if (id === null || !stories.length || stories.some((s) => s.id === id)) return null;
  const others = stories.filter((s) => componentOf(s.id) === componentOf(id)).slice(0, MAX_NAMED);
  const named = others.map((s) => `${s.name} (${storyPath(s.id)})`).join(', ');
  return [
    `${page} isn't among the stories Storybook lists: it may be hidden from its sidebar, or not exist.`,
    named && `Other states of its component: ${named}.`,
    'Pass allow_missing: true to add it anyway.',
  ]
    .filter(Boolean)
    .join(' ');
}

/** What an edit's context says of the story its page shows: what it's called and which files it's in. Null for none. */
export function storyOn(page: string | undefined, stories: Story[]) {
  const id = page === undefined ? null : storyId(page);
  const story = id === null ? undefined : stories.find((s) => s.id === id);
  if (!story) return null;
  const { title, name, file, component } = story;
  return { story: { title, name, ...(file && { file }), ...(component && { component }) } };
}

/** The stories for one tool call: read when first asked for, and only once. */
export function oncePerCall(read: () => Promise<Story[]>): () => Promise<Story[]> {
  let got: Promise<Story[]> | undefined;
  return () => {
    got ??= read().catch(() => []);
    return got;
  };
}

/** The stories if they can be had within `patience` ms, else none: for what mustn't wait on the app. */
export async function storiesSoon(read: () => Promise<Story[]>, patience: number): Promise<Story[]> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<Story[]>((done) => {
    timer = setTimeout(done, patience, []);
  });
  try {
    return await Promise.race([read().catch(() => []), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** What a listed page is for, which a run can't do with it. */
const listUse = (run: boolean) => (run ? FOR_RUN : 'Give a page to add_screen or add_screens.');

export function registerStoryTools(server: McpServer, read: () => Promise<Story[]>, run: boolean) {
  server.registerTool(
    'list_stories',
    {
      title: "List a Storybook's stories",
      description:
        'When the app the canvas shows is a Storybook: its components and their states, each with the page that shows ' +
        "it and the stories file it is in. A story hidden from the sidebar isn't listed. At most " +
        `${MAX_LISTED} states: narrow with query. ${listUse(run)}`,
      inputSchema: {
        query: z
          .string()
          .max(200)
          .optional()
          .describe('Words the component or state name must have, e.g. "button" or "input error".'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ query }) => {
      try {
        return text(listedStories(await read(), query, run));
      } catch (e) {
        return text({ components: [], note: unread(e instanceof Error ? e.message : 'no answer') });
      }
    },
  );
}
