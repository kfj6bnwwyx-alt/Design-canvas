// The context layer (SPEC.md section 7): what Claude needs to apply an edit
// the way the project would, gathered once instead of grepped for each edit.

import type { ProjectInfo } from './project.ts';

/** How the app switches theme, read from its CSS and packages. */
export type ThemeSwitch =
  /** A class on `<html>` turns the theme on, e.g. Tailwind's `dark`. */
  | { kind: 'class'; className: string }
  /** An attribute on `<html>` picks the theme, e.g. `data-theme="dark"` or Bootstrap's `data-bs-theme`. */
  | { kind: 'attribute'; name: string; values: string[] }
  /** Only `prefers-color-scheme`: a page in an iframe can't be given a different system theme. */
  | { kind: 'media' };

/** The project folder, said without a path: every path in the context is relative to it. */
export interface ProjectFolder {
  /** Whether a `package.json`, or Tailwind or Bootstrap in the folder's own files, was found (`project.root` is then `.`). False for a plain folder of static files. */
  detected: boolean;
  /** Where the canvas keeps its board, comments and edits, relative to the folder; null when it keeps nothing there. */
  canvasFiles: string | null;
}

/** What looks made by a build (`server/detect/generated.ts`), so that its source is changed instead. */
export interface Generated {
  /** Folders of the project that look generated, each with why. */
  folders: Record<string, string>;
  /** Files the context names that look generated, each with why. */
  files: Record<string, string>;
  /** The project folder's own name, when that is a build folder's. */
  projectFolder?: string;
}

/** A value written in a Tailwind 3 config or a Sass file, where the page shows no custom property for it. */
export interface FileValue {
  from: 'tailwind' | 'sass';
  /** `colors.brand`, `$primary`. */
  name: string;
  /** As written, never worked out. */
  value: string;
}

export interface ProjectContext {
  /** A Tailwind 3 config's and Sass variables' values, to be read only; absent when the project has neither. */
  fileValues?: FileValue[];
  /** What was detected. Its `root` is `.` (the project root, which paths below are relative to) or null; never an absolute path. */
  project: ProjectInfo;
  folder: ProjectFolder;
  /** Breakpoints in px by name: the project's, or its CSS framework's defaults. */
  breakpoints: Record<string, number>;
  /** Design tokens: CSS custom properties from `:root` and `@theme` blocks (`--color-brand: #0a66c2`). */
  tokens: Record<string, string>;
  /** Where each token is declared: the project files (relative paths) whose `:root`, `html` or `@theme` rules name it. */
  tokenFiles: Record<string, string[]>;
  /** Components by name with the file each lives in (from the file tree; `file:line` comes with source plugins). */
  components: { name: string; file: string }[];
  /** The project's own convention docs, relative to its root (`CLAUDE.md`, `DESIGN.md`, …). */
  docs: string[];
  /** Null when no theme switching was found. */
  theme: ThemeSwitch | null;
  /** What looks generated; absent when no folder was given. */
  generated?: Generated;
  /** What couldn't be gathered, in plain words. */
  gaps: string[];
}
