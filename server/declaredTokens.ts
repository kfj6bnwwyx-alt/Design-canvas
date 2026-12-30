// Where the project's stylesheets declare one token, read afresh: how the canvas checks a token it asked Claude to add
// when no open page uses it yet (docs/plan-controls-step-4.md). Read as text, like the context.

import type { TokenDeclaration } from '../src/shared/tokens.ts';
import { readStyles } from './context.ts';
import { rootDeclarations } from './rootDeclarations.ts';

const MOST_FILES = 10;

/** The files whose `:root`, `html` or `@theme` rules declare this token, each with the last value it gives there. */
export async function declaredTokens(root: string, name: string): Promise<TokenDeclaration[]> {
  const found: TokenDeclaration[] = [];
  for (const { file, css } of await readStyles(root)) {
    const value = rootDeclarations(css).get(name);
    if (value === undefined) continue;
    found.push({ file, value: value.replace(/\s*!important$/i, '').slice(0, 500) });
    if (found.length === MOST_FILES) break;
  }
  return found;
}
