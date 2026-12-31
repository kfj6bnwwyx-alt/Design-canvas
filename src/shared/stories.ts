// The stories of a Storybook target, and a story's page. The index is the project's: what's read from it is checked,
// bounded in number and length, and an id is only ever put in an address encoded.

import { isObject, str } from './guards.ts';
import { isPath, withoutHash } from './paths.ts';

export const MAX_STORIES = 2000;

export interface Story {
  /** `forms-button--default`. */
  id: string;
  /** `Forms/Button`. */
  title: string;
  /** `Default`. */
  name: string;
  /** The stories file, from the project's folder. */
  file?: string;
  /** The component's own file. */
  component?: string;
}

const MAX_ID = 300;
const MAX_TITLE = 200;
const MAX_NAME = 100;
const MAX_FILE = 300;

/** Control characters, and halves of a surrogate pair, which `encodeURIComponent` throws on. */
const ODD = /[\p{Cc}\p{Cs}]/u;
const ALL_ODD = new RegExp(ODD, 'gu');

const isId = (v: unknown): v is string => str(v, MAX_ID) && v.includes('--') && !ODD.test(v);

/** Cut before cleaning, so a pair the cut splits goes too. */
const text = (v: string, max: number) => v.slice(0, max).replace(ALL_ODD, '');

/** Whether a path stays in the project's folder: not absolute on any system, and never stepping out. */
const isInside = (v: unknown): v is string =>
  str(v, MAX_FILE) && !ODD.test(v) && !/^([a-z]:|\/|$)/i.test(v) && !v.includes('\\') && !v.split('/').includes('..');

/** One story from its parts, or null when its id or text won't do. A file that won't is left out. */
function storyOf(id: unknown, title: unknown, name: unknown, file: unknown, component: unknown): Story | null {
  if (!isId(id) || typeof title !== 'string' || typeof name !== 'string') return null;
  // Encoded, an id can be too long for a screen's path, which would be dropped as the saved board is read.
  if (!isPath(storyPath(id))) return null;
  return {
    id,
    title: text(title, MAX_TITLE),
    name: text(name, MAX_NAME),
    ...(isInside(file) && { file }),
    ...(isInside(component) && { component }),
  };
}

/** The stories among `list`, in its order, as many as are taken. An id comes once: the first that has it. */
function taken(list: unknown[], read: (item: Record<string, unknown>) => Story | null): Story[] {
  const out = new Map<string, Story>();
  for (const item of list) {
    const story = isObject(item) ? read(item) : null;
    if (story && !out.has(story.id)) out.set(story.id, story);
    if (out.size >= MAX_STORIES) break;
  }
  return [...out.values()];
}

const hasDev = (entry: unknown) => isObject(entry) && Array.isArray(entry.tags) && entry.tags.includes('dev');

/** The index writes a file as `./src/x`; written any other way, it isn't one of the project's. */
const fromRoot = (v: unknown) => (typeof v === 'string' && v.startsWith('./') ? v.slice(2) : null);

/** A story as its index entry has it: not a docs page or a test, nor one hidden from the sidebar. */
function fromEntry(e: Record<string, unknown>, tagged: boolean): Story | null {
  if (e.type !== 'story' || e.subtype === 'test' || (tagged && !hasDev(e))) return null;
  return storyOf(e.id, e.title, e.name, fromRoot(e.importPath), fromRoot(e.componentPath));
}

/** Whether an `index.json` is Storybook's, whatever stories it has. */
export const isStoryIndex = (body: unknown): boolean => isObject(body) && isObject(body.entries);

/** The stories in Storybook's `index.json`. */
export function parseStoryIndex(body: unknown): Story[] {
  const entries = isObject(body) && isObject(body.entries) ? Object.values(body.entries) : [];
  // Where nothing is tagged `dev` (an older Storybook, or none written), the tag says nothing about what's hidden.
  const tagged = entries.some(hasDev);
  return taken(entries, (e) => fromEntry(e, tagged));
}

/** What our server answers of the stories: `unread` says why where the app's index couldn't be read. */
export interface StoryList {
  stories: Story[];
  unread?: string;
}

/** The stories in our server's answer, `{ stories }`. */
export function parseStories(body: unknown): Story[] {
  const list = isObject(body) && Array.isArray(body.stories) ? body.stories : [];
  return taken(list, (s) => storyOf(s.id, s.title, s.name, s.file, s.component));
}

const STORY_PAGE = '/iframe.html?';

export const storyPath = (id: string) => `${STORY_PAGE}id=${encodeURIComponent(id)}&viewMode=story`;

/** One value of a query, decoded; undefined when it isn't there, null when its escapes are broken. */
function queryValue(query: string, key: string): string | null | undefined {
  const pair = query.split('&').find((p) => p.startsWith(`${key}=`));
  if (pair === undefined) return undefined;
  try {
    return decodeURIComponent(pair.slice(key.length + 1));
  } catch {
    return null;
  }
}

/** The story a path shows, or null when it isn't a story's page. */
export function storyId(path: string): string | null {
  if (!path.startsWith(STORY_PAGE)) return null;
  const query = withoutHash(path).slice(STORY_PAGE.length);
  // With no viewMode, Storybook shows the story.
  const mode = queryValue(query, 'viewMode');
  if (mode !== undefined && mode !== 'story') return null;
  const id = queryValue(query, 'id');
  return isId(id) ? id : null;
}

/** What a story's page is a state of: its id up to the last `--`. */
export function componentKey(path: string): string | null {
  const id = storyId(path);
  return id === null ? null : id.slice(0, id.lastIndexOf('--'));
}
