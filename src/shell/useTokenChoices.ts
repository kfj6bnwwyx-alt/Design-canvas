import { useMemo } from 'react';
import type { PartToken } from '../shared/partTokens.ts';
import { choicesOf, type TokenChoices, type TokenRow } from './tokenRows.ts';

/** The tokens an element's fields can be given: the page's, and those in force on it. */
export function useTokenChoices(rows: TokenRow[], parts: PartToken[] | undefined): TokenChoices {
  return useMemo(() => choicesOf(rows, parts), [rows, parts]);
}
