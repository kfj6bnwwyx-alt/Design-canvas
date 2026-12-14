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

export interface ProjectContext {
  project: ProjectInfo;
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
  /** What couldn't be gathered, in plain words. */
  gaps: string[];
}
