// What the canvas learned about the target project's source (SPEC.md section 3),
// served at `/__canvas/api/project`.

import type { CssFramework, Framework } from './edit.ts';

export interface ProjectInfo {
  /** The folder read, or null when no package.json or config was found. */
  root: string | null;
  framework: Framework;
  css: CssFramework;
  /** Present when `css` is `tailwind`. */
  tailwind?: TailwindTheme;
  /** What was detected and from where, plus anything that couldn't be read, in plain words. */
  notes: string[];
}

/**
 * The parts of a Tailwind theme the canvas snaps to. Values are px (rem at
 * 16px). Missing entries mean Tailwind's defaults for that version.
 */
export interface TailwindTheme {
  version: 3 | 4;
  /** v4 `--spacing`: px per step (`p-4` = 4 × spacing). Absent: 4px, the default. */
  spacing?: number;
  /** v3 `theme.spacing` keys (`18`, `4.5`) by name, merged over the defaults. */
  spacingKeys?: Record<string, number>;
  /** Font sizes by name (`sm`, `base`, `2xl`…) from v4 `--text-*`, merged over the defaults. */
  text?: Record<string, number>;
  /** Corner radii by name (`lg`) from v4 `--radius-*`, merged over the defaults. */
  radius?: Record<string, number>;
  /** Colour names in the project's palette (`primary`, `brand-500`): v3 `theme.colors`, v4 `--color-*`. */
  colors?: string[];
  /** Breakpoints by name (`md` = 768) from v3 `screens` or v4 `--breakpoint-*`, merged over the defaults. */
  breakpoints?: Record<string, number>;
}

export const UNKNOWN_PROJECT: ProjectInfo = { root: null, framework: 'unknown', css: 'none', notes: [] };

const FRAMEWORK_NAMES: Partial<Record<ProjectInfo['framework'], string>> = {
  react: 'React',
  vue: 'Vue',
  angular: 'Angular',
  svelte: 'Svelte',
};

/** A short line for the board title, e.g. `React · Tailwind 4`; empty when nothing was detected. */
export function projectLabel(p: ProjectInfo): string {
  const parts = [FRAMEWORK_NAMES[p.framework]];
  if (p.css === 'tailwind') parts.push(`Tailwind ${p.tailwind?.version ?? ''}`.trim());
  if (p.css === 'bootstrap') parts.push('Bootstrap');
  return parts.filter(Boolean).join(' · ');
}
