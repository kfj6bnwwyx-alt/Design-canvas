// Asking the server where the project's stylesheets declare a token.

import { parseDeclared, type TokenDeclaration } from '../shared/tokens.ts';
import { acting } from './pageKey.ts';

const DECLARED = '/__canvas/api/tokens/declared';

/** Null where it can't be told: no project folder, or the server doesn't answer. */
export async function declaredInFiles(name: string): Promise<TokenDeclaration[] | null> {
  try {
    const res = await acting(`${DECLARED}?name=${encodeURIComponent(name)}`);
    return res.ok ? parseDeclared(await res.json()) : null;
  } catch {
    return null;
  }
}
