import type { BootstrapTheme } from '../../src/shared/project.ts';
import { readColors } from './bootstrapColors.ts';
import { readFontSizes, readRadii, readSpacers } from './bootstrapSizes.ts';
import { SassScope } from './sassScope.ts';
import { assignments } from './sassSource.ts';

// Bootstrap's own Sass variables, as a project sets them in its `.scss`: read as text, never compiled. Plain values,
// a variable naming another, `@use … with (…)`, simple arithmetic on lengths and maps written out are read; anything
// computed by a function is named as unread and stays at Bootstrap's default.

export interface BootstrapRead {
  theme: BootstrapTheme;
  /** The variables that were read and are used, by name. */
  set: string[];
  /** The variables that are set but not in a form that can be read, by name. */
  unread: string[];
}

const once = (names: string[]) => [...new Set(names)];

/** What the project's Sass sets of the things the canvas names classes for: spacing, type sizes, corners and colours. */
export function readBootstrapTheme(sass: string): BootstrapRead {
  const scope = new SassScope(assignments(sass));
  const parts = [readSpacers(scope), readFontSizes(scope), readRadii(scope), readColors(scope)];
  return {
    theme: Object.assign({}, ...parts.map((p) => p.theme)),
    set: once(parts.flatMap((p) => p.set)),
    unread: once(parts.flatMap((p) => p.unread)),
  };
}
