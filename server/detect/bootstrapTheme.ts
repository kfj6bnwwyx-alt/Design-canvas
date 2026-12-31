import type { BootstrapTheme, BootstrapUnread } from '../../src/shared/project.ts';
import { readColors } from './bootstrapColors.ts';
import { type Part, readFontSizes, readRadii, readSpacers } from './bootstrapSizes.ts';
import { SassScope } from './sassScope.ts';
import { type Assignment, assignments } from './sassSource.ts';

// Bootstrap's own Sass variables, as a project sets them in its `.scss`: read as text, never compiled. Plain values,
// a variable naming another, `@use … with (…)`, simple arithmetic on lengths and maps written out are read; anything
// computed by a function is named as unread and stays at Bootstrap's default, unless the live page can be asked for it
// (`ask`: the canvas probes the class that stands for the value).

export interface BootstrapRead {
  theme: BootstrapTheme;
  /** The variables that were read and are used, by name. */
  set: string[];
  /** The variables that are set but not in a form that can be read, by name. */
  unread: string[];
}

/** What was read, and what the live page can be asked for the rest. */
export interface BootstrapReading extends BootstrapRead {
  ask: BootstrapUnread;
}

const once = <T>(items: T[]): T[] => [...new Set(items)];

/** The asks of every part as one, each list without repeats and in order. */
function joined(parts: Part[]): BootstrapUnread {
  const asks = parts.flatMap((p) => (p.ask ? [p.ask] : []));
  const fontSizes = once(asks.flatMap((a) => a.fontSizes ?? [])).sort((a, b) => a - b);
  const radii = once(asks.flatMap((a) => a.radii ?? []));
  const colors = once(asks.flatMap((a) => a.colors ?? []));
  return {
    ...(asks.some((a) => a.spacers) && { spacers: true as const }),
    ...(fontSizes.length && { fontSizes }),
    ...(radii.length && { radii }),
    ...(colors.length && { colors }),
  };
}

/** What the project's Sass sets of the things the canvas names classes for, and what of it the live page can be asked. */
export const readBootstrap = (sass: string): BootstrapReading => readAssignments(assignments(sass));

/** The same from the statements themselves, those of every file together. */
export function readAssignments(set: Assignment[]): BootstrapReading {
  const scope = new SassScope(set);
  const parts = [readSpacers(scope), readFontSizes(scope), readRadii(scope), readColors(scope)];
  return {
    theme: Object.assign({}, ...parts.map((p) => p.theme)),
    set: once(parts.flatMap((p) => p.set)),
    unread: once(parts.flatMap((p) => p.unread)),
    ask: joined(parts),
  };
}

/** What the project's Sass sets of the things the canvas names classes for: spacing, type sizes, corners and colours. */
export function readBootstrapTheme(sass: string): BootstrapRead {
  const { theme, set, unread } = readBootstrap(sass);
  return { theme, set, unread };
}
