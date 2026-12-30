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
  /** A route's file, or what the app starts from, rather than a part pages are made of. */
  page: boolean;
  /** The files that import it, each once, never its own. */
  uses: string[];
}

export interface ComponentIndex {
  /** The most used first. */
  components: ComponentInfo[];
  /** The files that are pages. */
  pages: string[];
  /** Whether everything was read. */
  complete: boolean;
}

/** What the canvas asks about a selected element, as its page said it. Untrusted. */
export interface ElementAsked {
  classes: string;
  html: string;
  text: string;
  source: string | null;
}

/** Why the canvas can't tell where an element is written. */
export type UnknownWhy = 'noSource' | 'several' | 'incomplete' | 'notFound';

/** Where an element is written: in a component's file, in a page's, or somewhere that can't be told. */
export type Owner =
  | { kind: 'component'; id: string; name: string; file: string; line: number; uses: number }
  | { kind: 'page'; file: string; line: number }
  | { kind: 'unknown'; why: UnknownWhy };
