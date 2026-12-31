// What the project has already, for the form that makes a component: the names there are, and the matches that are one.

import { useEffect, useRef, useState } from 'react';
import type { ComponentNames, MadeBy } from '../shared/components.ts';
import { isComponentName } from '../shared/makeComponent.ts';
import type { askMadeBy } from './componentsAsk.ts';
import { inTurns } from './inTurns.ts';
import type { MatchRow } from './makeForm.ts';
import { useServerEvent } from './serverEvents.ts';

type Asked = Parameters<typeof askMadeBy>[0];
export type AskMade = (el: Asked) => ReturnType<typeof askMadeBy>;
interface Heard {
  at: number;
  known: ReadonlyMap<string, MadeBy | null | 'unsure'>;
}

const NOTHING: Heard = { at: -1, known: new Map() };
const AT_ONCE = 2;

/**
 * The names the project has, asked for as the form opens and again when its code changes: undefined until it has said,
 * null when it couldn't.
 */
export function useNames(
  on: boolean,
  ask: () => Promise<ComponentNames | null>,
): { names: ComponentNames | null | undefined; changes: number } {
  const [names, setNames] = useState<ComponentNames | null | undefined>(undefined);
  const [changes, setChanges] = useState(0);
  useServerEvent('code-changed', () => setChanges((n) => n + 1));
  // biome-ignore lint/correctness/useExhaustiveDependencies: `changes` says when to ask again
  useEffect(() => {
    if (!on) {
      setNames(undefined);
      return;
    }
    let here = true;
    void ask().then((said) => here && setNames(said));
    return () => {
      here = false;
    };
  }, [on, changes]);
  return { names, changes };
}

/** What the project is asked of a match, or null for one that doesn't say where it is written. */
function askedOf({ read, isOwn }: MatchRow): string | null {
  const { source, classes = '', around, at = '' } = read ?? {};
  const tag = at.split(' ')[1];
  if (isOwn || !source || !tag) return null;
  return JSON.stringify({ classes, tag, source, ...(around && { around }) } satisfies Asked);
}

/**
 * Which matches are the whole of a component, where the project says so for certain, asked of those that would be
 * replaced; and whether it is still to say for any. What it couldn't say is asked again with whatever is asked next.
 */
export function useMade(on: boolean, rows: MatchRow[], chosen: MatchRow[], ask: AskMade, changes: number) {
  // Kept with the count of changes it was heard at: once the code has changed, none of it stands.
  const [heard, setHeard] = useState<Heard>(NOTHING);
  const known = heard.at === changes ? heard.known : NOTHING.known;
  const asking = useRef(new Set<string>());
  const latest = useRef(changes);
  latest.current = on ? changes : -1;
  useEffect(() => {
    if (!on) setHeard(NOTHING);
  }, [on]);
  useEffect(
    () => () => {
      latest.current = -1;
    },
    [],
  );
  const keys = on ? [...new Set(chosen.map(askedOf).filter((k) => k !== null))] : [];
  // biome-ignore lint/correctness/useExhaustiveDependencies: the keys, as one, are what is asked about
  useEffect(() => {
    const idOf = (key: string) => `${changes} ${key}`;
    const due = keys.filter((k) => !asking.current.has(idOf(k)) && (!known.has(k) || known.get(k) === 'unsure'));
    for (const key of due) asking.current.add(idOf(key));
    void inTurns(due, AT_ONCE, async (key) => {
      const by = latest.current === changes ? await ask(JSON.parse(key)) : null;
      asking.current.delete(idOf(key));
      if (latest.current !== changes) return;
      setHeard((had) => ({ at: changes, known: new Map(had.at === changes ? had.known : []).set(key, by) }));
    });
  }, [keys.join('\n'), changes]);
  const madeOf = (row: MatchRow): MadeBy | null => {
    const by = known.get(askedOf(row) ?? '');
    // Anything but a name as code writes one is no component's, and goes in no request.
    return by && by !== 'unsure' && isComponentName(by.name) ? by : null;
  };
  return { made: new Map(rows.map((r) => [r.key, madeOf(r)])), isAsking: keys.some((k) => !known.has(k)) };
}
