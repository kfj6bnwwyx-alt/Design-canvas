// The form for making a component (SPEC.md, "Make a component"): where it is offered, what is said of the name and of
// the matches, and the request they come to. Pure; useMakeComponent.ts holds it, MakeComponentForm.tsx draws it.

import type { ComponentNames } from '../shared/components.ts';
import {
  COMPONENT_NAME,
  MAX_READ_MATCHES,
  type MakeRequest,
  type MatchRead,
  type Replaced,
  type Varies,
} from '../shared/makeComponent.ts';
import { pageKey } from '../shared/paths.ts';
import type { TakenOut } from '../shared/similar.ts';
import type { Label } from './componentLabel.ts';
import { whatVaries } from './whatVaries.ts';

/** One is offered for what is written out in a page, or looks repeated: not for a component, nor what can't be told. */
export const canMake = (kind: Label['kind']): boolean => kind === 'one-off' || kind === 'repeated';

/** The name there is already, whatever its case: a Mac would write the one file over the other. */
export const nameTaken = (name: string, components: readonly string[]): string | null =>
  components.find((c) => c.toLowerCase() === name.toLowerCase()) ?? null;

/** What is wrong with a name, as it's typed; null for none, and before anything is. */
export function nameProblem(name: string, known: ComponentNames | null): string | null {
  if (!name) return null;
  if (!/^[A-Z]/.test(name)) return 'Start with a capital letter.';
  if (/[^A-Za-z0-9]/.test(name)) return 'Use letters and numbers only.';
  if (!COMPONENT_NAME.test(name)) return 'Use 60 characters at most.';
  const taken = nameTaken(name, known?.names ?? []);
  return taken && `The project already has ${taken}.`;
}

/** What is said of a name that can't be known to be free. */
export const uncertainName = (name: string, known: ComponentNames | null): string | null =>
  !name || known?.complete ? null : `Not all of the project could be read, so it may have a ${name} already.`;

export interface VariesRow extends Varies {
  /** What its tick is kept by, while the matches change. */
  key: string;
}

/** What differs between the matches left in, each ticked as the person has it. */
export function variesRows(matches: MatchRead[], ticked: ReadonlyMap<string, boolean>): VariesRow[] {
  const times = new Map<string, number>();
  return whatVaries(matches).map((v) => {
    const place = `${v.path}|${v.kind}`;
    const n = times.get(place) ?? 0;
    times.set(place, n + 1);
    const key = `${place}|${n}`;
    return { ...v, key, on: ticked.get(key) ?? v.on };
  });
}

export interface MatchRow {
  key: string;
  page: string;
  selector: string;
  /** What it says, or what finds it. */
  label: string;
  /** The selected one: it is what the component is made from, so it stays. */
  isOwn: boolean;
  isIn: boolean;
  /** Missing for one taken out before it was ever read. */
  read?: MatchRead;
}

/** What a match goes by: a page shown at three sizes has each once. */
export const matchKey = ({ page, selector }: TakenOut): string => `${pageKey(page)}|${selector}`;

const labelOf = (read: MatchRead): string => read.parts.find((p) => p.kind === 'text')?.value ?? read.selector;

/** The matches, each once, in the order they were first seen; then any taken out that no screen has shown. */
export function matchRows(seen: Iterable<MatchRead>, out: readonly TakenOut[], own: TakenOut): MatchRow[] {
  const outKeys = new Set(out.map(matchKey));
  const rows = new Map<string, MatchRow>();
  for (const read of seen) {
    const key = matchKey(read);
    if (rows.has(key)) continue;
    const { page, selector } = read;
    const isOwn = key === matchKey(own);
    rows.set(key, { key, page, selector, label: labelOf(read), isOwn, isIn: isOwn || !outKeys.has(key), read });
  }
  for (const { page, selector } of out) {
    const key = matchKey({ page, selector });
    if (!rows.has(key)) rows.set(key, { key, page, selector, label: selector, isOwn: false, isIn: false });
  }
  return [...rows.values()];
}

/** The rows that are left in and were read, and no more than one request takes; the selected one among them. */
export function chosenRows(rows: MatchRow[]): (MatchRow & { read: MatchRead })[] {
  const all = rows.filter((r): r is MatchRow & { read: MatchRead } => r.isIn && !!r.read);
  const own = all.findIndex((r) => r.isOwn);
  return own < MAX_READ_MATCHES ? all.slice(0, MAX_READ_MATCHES) : [...all.slice(0, MAX_READ_MATCHES - 1), all[own]];
}

/** In how many places the matches are written: one that several come from is one, and one that doesn't say is its own. */
export const placesOf = (matches: readonly MatchRead[]): number =>
  new Set(matches.map((m) => m.source ?? matchKey(m))).size;

export const adviceFor = (places: number): string | null =>
  places >= 3 ? null : `Used in ${places} ${places === 1 ? 'place' : 'places'}. A component helps most from three.`;

export function requestOf(name: string, varies: VariesRow[], rows: MatchRow[]): MakeRequest {
  return {
    name,
    varies: varies.map(({ key: _, ...v }) => v),
    replace: chosenRows(rows).map(
      ({ page, selector, read }): Replaced => ({ page, selector, ...(read.source && { source: read.source }) }),
    ),
  };
}

/** The form as it stands, and what can be done in it. */
export interface MakeForm {
  name: string;
  setName: (name: string) => void;
  problem: string | null;
  /** Why the name may be taken without the canvas knowing. */
  uncertain: string | null;
  varies: VariesRow[];
  setVaries: (key: string, on: boolean) => void;
  rows: MatchRow[];
  /** Leave a match out, or put it back. */
  setRow: (row: MatchRow, isIn: boolean) => void;
  /** Why not every match is here, when there are too many. */
  more: string | null;
  /** Screens still to say what they have. */
  waiting: string | null;
  advice: string | null;
  /** A component that one of the matches is already. */
  instead: string | null;
  takeInstead: () => void;
  sending: boolean;
  /** Why Claude can't be asked. */
  whyNot: string | null;
  send: () => void;
  cancel: () => void;
}
