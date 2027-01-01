// The project's components as the canvas reads them from its source (server/components/), and what it says of the
// element someone selected. Every name comes from a project's file, so it is shown as text and cut short.

import { isObject } from './guards.ts';

/** The longest name of a component that is kept. */
export const MAX_COMPONENT_NAME = 100;

/** A component a file exports, and the lines it is written on, from 1. */
export interface FoundComponent {
  name: string;
  line: number;
  end: number;
  isDefault: boolean;
}

export interface ImportedName {
  /** `default`, `*` or the name. */
  imported: string;
  /** What the file calls it; '' for an import that names nothing (`import('./Page')`). */
  local: string;
}

/** One `import`, or one `export … from` (`passesOn`). */
export interface ImportLine {
  from: string;
  names: ImportedName[];
  passesOn: boolean;
}

export interface ComponentInfo {
  /** `src/ui/Button.tsx#Button`. */
  id: string;
  name: string;
  /** Relative to the project, with `/`. */
  file: string;
  line: number;
  end: number;
  /** What a route shows by itself, or what the app starts from, rather than a part pages are made of. */
  page: boolean;
  /** It may be either: a layout, a guard round a page, one of several an entry shows, or a page something else uses. */
  maybePage: boolean;
  /** One of those that may be either, known to go around pages. It is still treated as one that may be a page. */
  layout?: true;
  /** The files that import it, each once, never its own. */
  uses: string[];
}

export interface ComponentIndex {
  /** Every one found, the most used first, pages among them. */
  components: ComponentInfo[];
  /** The files that are pages. */
  pages: string[];
  /** The files that may be pages, and aren't known to be. */
  maybePages: string[];
  /** The addresses each page's file is known to be shown at (`/orders/:id`): fewer than there are, never a guess. */
  routes: Record<string, string[]>;
  /** Whether everything was read. If not, uses may be missing, and what isn't a page here may be one. */
  complete: boolean;
}

/** What the canvas asks about a selected element, as its page said it. Untrusted. */
export interface ElementAsked {
  classes: string;
  html: string;
  text: string;
  source: string | null;
}

/**
 * Why the canvas can't tell where an element is written: nothing on it says (`noSource`), its page's word doesn't fit
 * the file (`stale`), its classes are found but nothing ties it to them (`onlyClasses`) or are in several places
 * (`several`) or in none (`notFound`), not everything could be read (`incomplete`), or it is found, in what may be a page
 * or a part (`mayBePage`), in what goes around pages (`layout`) or in a part its file doesn't export (`notExported`).
 */
export const UNKNOWN_WHYS = [
  'noSource',
  'stale',
  'onlyClasses',
  'several',
  'notFound',
  'incomplete',
  'mayBePage',
  'layout',
  'notExported',
] as const;
export type UnknownWhy = (typeof UNKNOWN_WHYS)[number];

/**
 * Where an element is written: in a component, in a page, or somewhere that can't be told. `line` is always the
 * element's own; a component's first line is `declaredAt`.
 */
export type Owner =
  | { kind: 'component'; id: string; name: string; file: string; line: number; declaredAt: number; uses: number }
  | { kind: 'page'; file: string; line: number }
  | { kind: 'unknown'; why: UnknownWhy };

/** What a designer does with a prop: a fixed list of words, on or off, what goes in, a place for content, or else. */
export type PartKind = 'variant' | 'state' | 'content' | 'slot' | 'other';

/** One prop of a component, and what the places that use it really write for it. */
export interface Part {
  name: string;
  kind: PartKind;
  /** The words a variant takes. */
  values?: string[];
  fallback?: string;
  /** The values written out, the most used first. */
  used: { value: string; count: number }[];
  /** The uses that work it out in code, or may (a spread). */
  inCode: number;
  /** The uses that leave it out. */
  unset: number;
  /** No slot, and yet what it is given may be put on the page. */
  mayHold?: true;
}

/** Whether a component's instances can be told on a page: every one, some that it shows in one form only, or none. */
export type Countable = 'yes' | 'some' | 'no';

export interface ComponentDetail extends ComponentInfo {
  /** The comment above it in code; null when there is none. */
  about: string | null;
  parts: Part[];
  /** Not all of its props could be read: *See the file*. */
  unread: boolean;
  /** Not all the places that use it were read, or some can't be told, so there may be more than is counted. */
  partial: boolean;
  countable: Countable;
  /** The custom properties its own file names. */
  tokens: string[];
  /** The files that import it, and how often each writes it; `route` for a page whose address is written whole. */
  usedIn: { file: string; count: number; route?: string }[];
  /** Its own file names it somewhere else, so may use it too: added to the answer the shell asks for (server/ownMentions.ts). */
  usedInside?: boolean;
}

/** How many tags of it the files that were read write. */
export const tagsWritten = ({ usedIn }: Pick<ComponentDetail, 'usedIn'>): number =>
  usedIn.reduce((sum, u) => sum + u.count, 0);

/** One row of the list of components. A page is not one, nor is what may be a page. */
export interface ListedComponent {
  id: string;
  name: string;
  file: string;
  /** How many files use it. */
  uses: number;
}

export interface ComponentList {
  components: ListedComponent[];
  /** Whether everything was read. If not, uses may be missing. */
  complete: boolean;
  /** How many more there are than are listed. */
  more: number;
}

/** What a new component can't be called. */
export interface ComponentNames {
  /** Every component's name, whether or not its file exports it, and the files' where most of them are. */
  names: string[];
  /** Whether that is all of them. */
  complete: boolean;
  /** Where most of the project's components are, relative to it; null when it has none. */
  folder: string | null;
}

/** The component an element is the whole of. */
export type MadeBy = Pick<ComponentInfo, 'id' | 'name'>;

/**
 * Whether a component may be a page. One that no file imports can't be told from a page of a router that isn't read, so
 * it isn't called a component either.
 */
export const mayBeAPage = (c: ComponentInfo): boolean => c.maybePage || (!c.page && c.uses.length === 0);

/** What is in a selected element, by the source places of what is written in another file than it is. */
export interface Contents {
  /** Where the element is written. */
  at: string;
  /** Where the nearest element around it that says is written. */
  around: string | null;
  held: { source: string; text: boolean }[];
  /** There is more than `held` has. */
  more?: true;
  /** No element and no text in it at all. */
  bare: boolean;
}

export const MAX_HELD = 20;
const MAX_PLACE = 320;

const isPlaceText = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_PLACE;

export const isContents = (v: unknown): v is Contents =>
  isObject(v) &&
  isPlaceText(v.at) &&
  (v.around === null || isPlaceText(v.around)) &&
  typeof v.bare === 'boolean' &&
  Array.isArray(v.held) &&
  v.held.length <= MAX_HELD &&
  v.held.every((h) => isObject(h) && isPlaceText(h.source) && typeof h.text === 'boolean');

/** An instance with nothing in it on the page, though it may be given something it doesn't show now. */
export const NOTHING_SHOWN = 'Nothing shown';

export interface SlotRow {
  name: string;
  /** What this instance has in it: names, `text` or `NOTHING_SHOWN`; null where it can't be told. */
  holds: string | null;
  /** What the code usually puts there, where the component has several. */
  usual: string[];
}
