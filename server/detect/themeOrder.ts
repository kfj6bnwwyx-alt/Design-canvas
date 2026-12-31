import path from 'node:path';
import { spend } from '../readBudget.ts';
import type { SheetFacts } from './paletteRead.ts';

// The order Tailwind 4 reads a project's `@theme` blocks in. A sheet's imports come before what it says itself, so a
// name declared in one sheet and reset in another is there or not by who imports whom, not by what the files are called.

/** A step of reading a theme: a sheet, or null where Tailwind's own theme comes in. */
export type Step = string | null;

export interface ThemeOrders {
  /** For each stylesheet the project gives Tailwind to build, its steps. */
  builds: Step[][];
  /** The sheets no build takes in, as far as their imports say (an alias, or an import from code, isn't followed). */
  loose: string[];
}

const MAX_STEPS = 2000;
/** What following one import costs of the reading's share. */
const PER_IMPORT = 20;
const TAILWIND_THEME = /^tailwindcss(?:\/(?:index|theme)(?:\.css)?)?$/;

function targetOf(sheet: SheetFacts, target: string): string {
  spend(PER_IMPORT);
  return path.resolve(path.dirname(sheet.file), target);
}

/** What a build that starts at this sheet reads, in order. */
function stepsFrom(start: SheetFacts, byFile: Map<string, SheetFacts>): Step[] {
  const steps: Step[] = [];
  const within = new Set<SheetFacts>();
  let budget = MAX_STEPS;
  const visit = (sheet: SheetFacts): void => {
    if (within.has(sheet) || budget-- <= 0) return;
    within.add(sheet);
    for (const target of sheet.named) {
      const next = byFile.get(targetOf(sheet, target));
      if (TAILWIND_THEME.test(target)) steps.push(null);
      else if (next) visit(next);
    }
    within.delete(sheet);
    steps.push(sheet.file);
  };
  visit(start);
  return steps;
}

export function themeOrders(sheets: SheetFacts[]): ThemeOrders {
  const byFile = new Map(sheets.map((s) => [s.file, s]));
  const imported = new Set(sheets.flatMap((s) => s.named.map((target) => targetOf(s, target))));
  const builds = sheets
    .filter((s) => !imported.has(s.file))
    .map((s) => stepsFrom(s, byFile))
    .filter((steps) => steps.includes(null));
  // Sheets that import each other in a ring have no first one: the one that names Tailwind stands for it.
  for (const entry of sheets.filter((s) => s.entry)) {
    spend(builds.reduce((sum, steps) => sum + steps.length, 0));
    if (!builds.some((steps) => steps.includes(entry.file))) builds.push(stepsFrom(entry, byFile));
  }
  const taken = new Set(builds.flat());
  return { builds, loose: sheets.map((s) => s.file).filter((file) => !taken.has(file)) };
}
