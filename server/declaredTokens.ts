// Where the project's stylesheets declare one token: how the canvas checks a token it asked Claude to add when no open
// page uses it yet, and whether a new token's name is taken (docs/plan-controls-step-4.md). Read as text, like the context.

import type { TokenDeclaration } from '../src/shared/tokens.ts';
import { readStyles } from './context.ts';
import { goThrough } from './readBudget.ts';
import { declaredElsewhere, rootDeclarations } from './rootDeclarations.ts';
import { unimportant } from './textScan.ts';

const MOST_FILES = 10;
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
    const onRoot = (text: string) => rootDeclarations(text, { inlineTheme: false }).get(name);
    const value = goThrough(file, 'declared', css, onRoot, undefined);
    if (value !== undefined && room(false)) found.push(as(file, value));
    const other = room(true) ? goThrough(file, 'elsewhere', css, (text) => declaredElsewhere(text, name), null) : null;
    if (other) found.push(as(file, other.value, other.where));
  }
  return found;
}
