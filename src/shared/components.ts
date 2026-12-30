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
