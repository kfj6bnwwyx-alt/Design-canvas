// What the project has already, for the form that makes a component: the names there are, and a match that is one.

import { useEffect, useRef, useState } from 'react';
import { type ComponentNames, MAX_COMPONENT_NAME, type MadeBy } from '../shared/components.ts';
import type { askMadeBy } from './componentsAsk.ts';
import type { MatchRow } from './makeForm.ts';
import { useServerEvent } from './serverEvents.ts';

type AskMade = (el: Parameters<typeof askMadeBy>[0]) => Promise<MadeBy | null>;

/** The names the project has, asked for as the form opens and again when its code changes. */
export function useNames(on: boolean, ask: () => Promise<ComponentNames | null>): ComponentNames | null {
  const [known, setKnown] = useState<ComponentNames | null>(null);
  const [changes, setChanges] = useState(0);
  useServerEvent('code-changed', () => setChanges((n) => n + 1));
  // biome-ignore lint/correctness/useExhaustiveDependencies: `changes` says when to ask again
  useEffect(() => {
    if (!on) return;
    let here = true;
    void ask().then((names) => here && setKnown(names));
    return () => {
      here = false;
    };
  }, [on, changes]);
  return known;
}

/** A name as code writes one: anything else is no component's, and goes in no request. */
const IS_NAME = /^[A-Za-z_$][\w$]*$/;

/** The first of these that is a component, by what is known and what the project then says. */
async function firstMade(keys: string[], known: Map<string, MadeBy | null>, ask: AskMade, still: () => boolean) {
  for (const key of keys) {
    const by = known.get(key) ?? (known.has(key) ? null : await ask(JSON.parse(key)));
    if (!still()) return null;
    known.set(key, by);
    if (by && by.name.length <= MAX_COMPONENT_NAME && IS_NAME.test(by.name)) return { key, by };
  }
  return null;
}

/** The component one of the matches is the whole of, where the project says so for certain. */
export function useInstead(rows: MatchRow[], ask: AskMade): MadeBy | null {
  const known = useRef(new Map<string, MadeBy | null>());
  const [found, setFound] = useState<{ key: string; by: MadeBy } | null>(null);
  const sources = rows.flatMap(({ read, isOwn }) => {
    const { source, classes = '', around, at = '' } = read ?? {};
    const tag = at.split(' ')[1];
    return source && tag && !isOwn ? [{ classes, tag, source, ...(around && { around }) }] : [];
  });
  const keys = sources.map((s) => JSON.stringify(s));
  const all = [...new Set(keys)].join('\n');
  // biome-ignore lint/correctness/useExhaustiveDependencies: `all` is what is asked about
  useEffect(() => {
    let here = true;
    const asked = all.split('\n').filter(Boolean);
    void firstMade(asked, known.current, ask, () => here).then((made) => here && setFound(made));
    return () => {
      here = false;
    };
  }, [all]);
  return found && keys.includes(found.key) ? found.by : null;
}
