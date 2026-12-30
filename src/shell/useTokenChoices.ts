import { useMemo } from 'react';
import type { PartToken } from '../shared/partTokens.ts';
import { choicesOf, type TokenChoices } from './tokenRows.ts';
import type { TokensApi } from './useTokens.ts';

/** The tokens an element's fields can be given: the pages', and those in force on it, its own page's put first. */
export function useTokenChoices(
  { rows, declaredOn }: Pick<TokensApi, 'rows' | 'declaredOn'>,
  frameId: string | undefined,
  parts: PartToken[] | undefined,
): TokenChoices {
  // As text, so the choices are made again only when what the page declares changes.
  const missing = rows.flatMap((r) => (frameId && !declaredOn(frameId, r.name) ? [r.name] : [])).join(' ');
  return useMemo(() => {
    const not = new Set(missing.split(' '));
    return choicesOf(rows, parts, (name) => !not.has(name));
  }, [rows, parts, missing]);
}
