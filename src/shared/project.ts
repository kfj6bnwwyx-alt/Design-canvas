// What the canvas learned about the target project's source (SPEC.md section 3),
// served at `/__canvas/api/project`.

import type { CssFramework, Framework } from './edit.ts';

export interface ProjectInfo {
  /** The folder read, or null when no package.json or config was found. */
  root: string | null;
  framework: Framework;
  css: CssFramework;
  /** The versions of React, Vue, Angular and Bootstrap the project has, where its package.json names them. */
  versions?: PackageVersions;
  /** Present when `css` is `tailwind`. */
  tailwind?: TailwindTheme;
  /** Present when `css` is `bootstrap` and the project's Sass changes what the canvas would otherwise assume. */
  bootstrap?: BootstrapTheme;
  /** What was detected and from where, plus anything that couldn't be read, in plain words. */
  notes: string[];
}

export type VersionedPackage = 'react' | 'vue' | 'angular' | 'bootstrap';

export interface PackageVersion {
  /** `18.3.1`: the installed package's, else the first version of the declared range. */
  version: string;
  /** Whether it was read from the installed package, not from package.json's range. */
  installed: boolean;
}

export type PackageVersions = Partial<Record<VersionedPackage, PackageVersion>>;

/**
 * What a Bootstrap project's Sass variables change, read as text from its `.scss` files: the values of the utilities
 * the canvas names. Missing entries mean Bootstrap's defaults.
 */
export interface BootstrapTheme {
  /** `spacers` 0–5 in px, from `$spacer` (`p-3` is one spacer). */
  spacers?: number[];
  /** Theme colours by name (`primary`) as `#rrggbb`, from `$primary` and the like. */
  colors?: Record<string, string>;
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
  /** v4 `--spacing-gutter: 40px` and the like: named steps beside the numeric ones (`p-gutter`), by name without the namespace. */
  spacingNames?: Record<string, number>;
  /** v4 `--leading-*` names (`tight`), whatever their values: `leading-tight` is a class for the token. */
  leadings?: string[];
  /** Font sizes by name (`sm`, `base`, `2xl`…) from v4 `--text-*`, merged over the defaults. */
  text?: Record<string, number>;
  /** Corner radii by name (`lg`) from v4 `--radius-*`, merged over the defaults. */
  radius?: Record<string, number>;
  /** Colour names in the project's palette (`primary`, `brand-500`): v3 `theme.colors`, v4 `--color-*`. */
  colors?: string[];
  /**
   * `colors` is every colour the project adds: its config or stylesheets were read through with no plugin,
   * preset, spread or import that could add more. Only then is a `bg-*` or `text-*` name outside `colors` and
   * Tailwind's own palette no colour. Absent: unknown, so a name that isn't another utility is taken as one.
   */
  paletteRead?: boolean;
  /** Breakpoints by name (`md` = 768) from v3 `screens` or v4 `--breakpoint-*`, merged over the defaults. */
  breakpoints?: Record<string, number>;
  /**
   * v3 tables the config sets in `theme` itself, written out in full, rather than in `theme.extend`: Tailwind's own
   * entries for them are gone, so only the ones listed exist. Absent: the tables extend the defaults.
   */
  replaces?: ReplacedTable[];
}

export type ReplacedTable = 'spacing' | 'text' | 'radius' | 'breakpoints' | 'colors';

export const UNKNOWN_PROJECT: ProjectInfo = { root: null, framework: 'unknown', css: 'none', notes: [] };

const FRAMEWORK_NAMES: Partial<Record<ProjectInfo['framework'], string>> = {
  react: 'React',
  vue: 'Vue',
  angular: 'Angular',
  svelte: 'Svelte',
};

const majorOf = (v: PackageVersion | undefined) => (v ? ` ${v.version.split('.')[0]}` : '');

/** The framework's name, with its major version where the project's package.json gave one. */
function frameworkLabel(p: ProjectInfo): string | undefined {
  const name = FRAMEWORK_NAMES[p.framework];
  if (!name) return undefined;
  const key = p.framework as VersionedPackage;
  return `${name}${key in (p.versions ?? {}) ? majorOf(p.versions?.[key]) : ''}`;
}

/** A short line for the board title, e.g. `React 19 · Tailwind 4`; empty when nothing was detected. */
export function projectLabel(p: ProjectInfo): string {
  const parts = [frameworkLabel(p)];
  if (p.css === 'tailwind') parts.push(`Tailwind ${p.tailwind?.version ?? ''}`.trim());
  if (p.css === 'bootstrap') parts.push(`Bootstrap${majorOf(p.versions?.bootstrap)}`);
  return parts.filter(Boolean).join(' · ');
}
