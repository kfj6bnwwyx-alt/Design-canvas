import type { BootstrapTheme } from '../../src/shared/project.ts';

// Bootstrap's own Sass variables, as a project sets them in its `.scss`: read as text, never compiled, and only the
// plain forms (`$spacer: 1.25rem`, `$primary: #7b2cbf`, `$primary: $purple`). Anything computed is named as unread.

/** `spacers` 1–5 as multiples of `$spacer` in Bootstrap 5.3's map; 0 is 0. */
const SPACER_STEPS = [0, 0.25, 0.5, 1, 1.5, 3];
const COLOR_NAMES = ['primary', 'secondary', 'success', 'danger', 'warning', 'info', 'light', 'dark', 'white', 'black'];

export interface BootstrapRead {
  theme: BootstrapTheme;
  /** The variables that are set but not in a form that can be read, by name. */
  unread: string[];
}

const withoutComments = (sass: string) => sass.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** The text of the parenthesis group that opens at `open`, and nothing past its close; the rest of the text if it never closes. */
function group(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    depth += text[i] === '(' ? 1 : text[i] === ')' ? -1 : 0;
    if (depth === 0) return text.slice(open + 1, i);
  }
  return text.slice(open + 1);
}

/** The pieces of a list between its top-level commas: a value like `rgb(1, 2, 3)` stays whole. */
function topLevelItems(list: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < list.length; i++) {
    depth += list[i] === '(' ? 1 : list[i] === ')' ? -1 : 0;
    if (list[i] === ',' && depth === 0) {
      items.push(list.slice(from, i));
      from = i + 1;
    }
  }
  return [...items, list.slice(from)];
}

/** The variables a module is configured with: `@use "bootstrap/scss/bootstrap" with ($primary: #7b2cbf, …)`. */
function configured(sass: string): [string, string][] {
  const out: [string, string][] = [];
  for (const m of sass.matchAll(/@use\s+[^;]*?\bwith\s*(?=\()/g)) {
    for (const item of topLevelItems(group(sass, m.index + m[0].length))) {
      const pair = /^\s*\$([\w-]+)\s*:\s*([\s\S]*?)\s*$/.exec(item);
      if (pair) out.push([pair[1], pair[2].replace(/\s+/g, ' ')]);
    }
  }
  return out;
}

/** Every `$name: value` in the text, the last one for a name winning, a `!default` flag and the end of the line dropped. */
function variables(source: string): Map<string, string> {
  const sass = withoutComments(source);
  const found = new Map<string, string>();
  for (const [, name, value] of sass.matchAll(/^\s*\$([\w-]+)\s*:\s*([^;\n]*?)\s*(?:!default\s*)?;?\s*$/gm)) {
    found.set(name, value.trim());
  }
  for (const [name, value] of configured(sass)) found.set(name, value);
  return found;
}

/** `#abc` as `#aabbcc`, lowercase; null for anything that isn't a plain hex colour. */
function hex(value: string): string | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (!m) return null;
  const digits = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return `#${digits.toLowerCase()}`;
}

/** A variable's colour, following a reference to another variable a few steps. */
function colorOf(name: string, vars: Map<string, string>, depth = 3): string | null {
  const value = vars.get(name);
  if (value === undefined) return null;
  const ref = /^\$([\w-]+)$/.exec(value);
  return ref && depth > 0 ? colorOf(ref[1], vars, depth - 1) : hex(value);
}

/** `1.25rem` or `20px` as px (rem at 16px); null for an expression. */
function lengthPx(value: string): number | null {
  const m = /^(\d*\.?\d+)(rem|px)$/.exec(value);
  return m ? Number(m[1]) * (m[2] === 'rem' ? 16 : 1) : null;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** What the project's Sass sets of the things the canvas names classes for: the spacers and the theme colours. */
export function readBootstrapTheme(sass: string): BootstrapRead {
  const vars = variables(sass);
  const theme: BootstrapTheme = {};
  const unread: string[] = [];
  // `map-merge($spacers, (6: …))` only adds steps the canvas has no class for; any other map replaces the six.
  const replaced = vars.has('spacers') && !vars.get('spacers')?.startsWith('map-merge(');
  if (replaced) unread.push('$spacers');
  const spacer = vars.get('spacer');
  const px = spacer === undefined ? null : lengthPx(spacer);
  if (px !== null && !replaced) theme.spacers = SPACER_STEPS.map((n) => round(n * px));
  else if (spacer !== undefined) unread.unshift('$spacer');
  const colors: Record<string, string> = {};
  for (const name of COLOR_NAMES) {
    const color = colorOf(name, vars);
    if (color) colors[name] = color;
    else if (vars.has(name)) unread.push(`$${name}`);
  }
  if (Object.keys(colors).length) theme.colors = colors;
  return { theme, unread };
}
