// The project's components as the canvas reads them from its source (server/components/), and what it says of the
// element someone selected. Every name comes from a project's file, so it is shown as text and cut short.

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
 * or a part (`mayBePage`) or in a part its file doesn't export (`notExported`).
 */
export const UNKNOWN_WHYS = [
  'noSource',
  'stale',
  'onlyClasses',
  'several',
  'notFound',
  'incomplete',
  'mayBePage',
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
