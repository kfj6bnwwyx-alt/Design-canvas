// Where the project's stylesheets declare one token: how the canvas checks a token it asked Claude to add when no open
// page uses it yet, and whether a new token's name is taken (docs/plan-controls-step-4.md). Read as text, like the context.

import type { TokenDeclaration } from '../src/shared/tokens.ts';
import { readStyles } from './context.ts';
import { declaredElsewhere, rootDeclarations } from './rootDeclarations.ts';

const MOST_FILES = 10;
const IMPORTANT = '!important';

/** The value without its `!important`, by the end of the text alone: a pattern for it is slow on a long run of spaces. */
function unimportant(value: string): string {
  const text = value.trimEnd();
  return text.toLowerCase().endsWith(IMPORTANT) ? text.slice(0, -IMPORTANT.length).trimEnd() : text;
}

const as = (file: string, value: string, where?: string): TokenDeclaration => ({
  file,
  value: unimportant(value).slice(0, 500),
  ...(where && { where }),
});

/**
 * The declarations of this token: the files whose `:root`, `html` or `@theme` rules give it, each with the last value
 * there, and, with `where`, the first place in each file that declares it anywhere else.
 */
export async function declaredTokens(root: string, name: string, styles = readStyles): Promise<TokenDeclaration[]> {
  const found: TokenDeclaration[] = [];
  const room = (elsewhere: boolean) => found.filter((d) => !!d.where === elsewhere).length < MOST_FILES;
  for (const { file, css } of await styles(root)) {
    const value = rootDeclarations(css, { inlineTheme: false }).get(name);
    if (value !== undefined && room(false)) found.push(as(file, value));
    const other = room(true) ? declaredElsewhere(css, name) : null;
    if (other) found.push(as(file, other.value, other.where));
  }
  return found;
}
