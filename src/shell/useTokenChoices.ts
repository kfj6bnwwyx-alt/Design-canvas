import { useEffect, useMemo } from 'react';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { choicesOf, type TokenChoices } from './tokenRows.ts';
import { useLatest } from './useLatest.ts';
import type { TokensApi } from './useTokens.ts';

type Selected = Pick<ElementSnapshot, 'id' | 'tokens' | 'fontToken' | 'partTokens'>;

/** The tokens the element's own values come from: its page has them, whatever its last read said. */
const usedBy = (el: Selected | undefined): Set<string | undefined> =>
  new Set([...Object.values(el?.tokens ?? {}), el?.fontToken]);

/**
 * The tokens an element's fields can be given: the pages', and those in force on it, its own page's put first. Its
 * screen is read again as it is selected, since a page's first read may have come before all its stylesheets.
 */
export function useTokenChoices(
  { rows, declaredOn, readAgain }: Pick<TokensApi, 'rows' | 'declaredOn' | 'readAgain'>,
  frameId: string | undefined,
  el: Selected | undefined,
): TokenChoices {
  const ask = useLatest(readAgain);
  const id = el?.id;
  useEffect(() => {
    if (frameId && id !== undefined) ask.current(frameId);
  }, [frameId, id, ask]);
  const used = usedBy(el);
  const here = (name: string) => !frameId || used.has(name) || declaredOn(frameId, name);
  // As text, so the choices are made again only when what the page declares changes.
  const missing = rows.flatMap((r) => (here(r.name) ? [] : [r.name])).join(' ');
  const parts = el?.partTokens;
  return useMemo(() => {
    const not = new Set(missing.split(' '));
    return choicesOf(rows, parts, (name) => !not.has(name));
  }, [rows, parts, missing]);
}
