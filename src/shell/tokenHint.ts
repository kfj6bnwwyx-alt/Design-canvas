// A raw value picked for a field that has a token named for that use pointing at it: which one, and which hints the
// person has closed. View state for the tab, never saved, sent or undone.

import type { StyleProp } from '../shared/protocol.ts';
import { isRaw } from './tokenLayers.ts';
import type { TokenChoice } from './tokenRows.ts';
import { fitsField } from './tokenScope.ts';

/** The one token that fits the field and points straight at this raw one; null where there's none, or two to pick from. */
export function betterToken(prop: string, token: string | undefined, choices: readonly TokenChoice[]): string | null {
  const used = choices.find((c) => c.name === token);
  if (!used || !isRaw(used)) return null;
  const better = choices.filter((c) => c.pointsAt === token && !c.elsewhere && fitsField(prop, c.name));
  return better.length === 1 ? better[0].name : null;
}

type GroupChoices = Record<'colors' | 'sizes', readonly TokenChoice[]>;

export interface Hint {
  token: string;
  /** The changed properties it would be given to. */
  props: StyleProp[];
}

/** The one hint a group of fields shows: the first there is, with every property of the group it goes for. */
export function hintFor(
  props: readonly StyleProp[],
  tokens: Partial<Record<string, string>> | undefined,
  changed: ReadonlySet<string>,
  choices: Pick<GroupChoices, 'colors' | 'sizes'>,
  isClosed: (prop: string) => boolean,
): Hint | null {
  const found = props
    .filter((prop) => changed.has(prop) && !isClosed(prop))
    .flatMap((prop) => {
      const list = prop.endsWith('color') ? choices.colors : choices.sizes;
      const token = betterToken(prop, tokens?.[prop], list);
      return token ? [{ prop, token }] : [];
    });
  if (!found.length) return null;
  const { token } = found[0];
  return { token, props: found.filter((f) => f.token === token).map((f) => f.prop) };
}

export function createTokenHints() {
  const closed = new Set<string>();
  const listeners = new Set<() => void>();
  let version = 0;
  return {
    close(props: readonly string[]) {
      for (const prop of props) closed.add(prop);
      version += 1;
      for (const listener of listeners) listener();
    },
    isClosed: (prop: string) => closed.has(prop),
    version: () => version,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type TokenHints = ReturnType<typeof createTokenHints>;

/** For the life of the tab. */
export const tokenHints = createTokenHints();
