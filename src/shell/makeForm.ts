// The form for making a component (SPEC.md, "Make a component"): where it is offered, what is said of the name and of
// the matches, and the request they come to. Pure; useMakeComponent.ts holds it, MakeComponentForm.tsx draws it.

import type { ComponentNames } from '../shared/components.ts';
import {
  COMPONENT_NAME,
  isReserved,
  MAX_EXAMPLES,
  MAX_READ_MATCHES,
  MAX_VARIES,
  type MakeRequest,
  type MatchRead,
  nameTaken,
  type Replaced,
  type Varies,
} from '../shared/makeComponent.ts';
import { pageKey } from '../shared/paths.ts';
import type { TakenOut } from '../shared/similar.ts';
import type { Label } from './componentLabel.ts';
import type { VariesRow } from './propChoices.ts';
import type { KeyedVaries, LookVaries } from './whatVaries.ts';

/** One is offered for what is written out in a page, or looks repeated: not for a component, nor what can't be told. */
export const canMake = (kind: Label['kind']): boolean => kind === 'one-off' || kind === 'repeated';

/** What is wrong with a name, as it's typed; null for none, and before anything is. */
export function nameProblem(name: string, known: ComponentNames | null | undefined): string | null {
  if (!name) return null;
  if (!/^[A-Z]/.test(name)) return 'Start with a capital letter.';
  if (/[^A-Za-z0-9]/.test(name)) return 'Use letters and numbers only.';
  if (!COMPONENT_NAME.test(name)) return 'Use 60 characters at most.';
  if (isReserved(name)) return `${name} is a name JavaScript or React has already.`;
  const taken = nameTaken(name, known?.names ?? []);
  return taken && `The project already has ${taken}.`;
}

/** What is said of a name that can't be known to be free: `known` is null once that can't be told, undefined till then. */
export function uncertainName(name: string, known: ComponentNames | null | undefined): string | null {
  if (!name || known?.complete) return null;
  if (known === undefined) return 'Checking the name…';
  return `Not all of the project could be read, so it may have a ${name} already.`;
}

/** What is said under what varies: that there may be more, or that nothing does and what was compared for that. */
export function variesNotes(matches: readonly MatchRead[], varies: readonly KeyedVaries[]): string[] {
  const notes = [
    ...(varies.some((v) => v.unpaired)
      ? ['Some have more parts than others, and nothing says which is which, so those parts are listed apart.']
      : []),
    ...(matches.some((m) => m.more) || varies.length >= MAX_VARIES
      ? ['Too much is in it to read it all, so more may vary.']
      : []),
    ...(matches.some((m) => m.hidden) ? ['A field or something private in them isn’t read, so more may vary.'] : []),
  ];
  if (varies.length) return notes;
  if (notes.length) return ['Nothing in what was read.', ...notes];
  return [
    matches.length > 1
      ? 'No words, pictures, links or colours differ. Styles inside them weren’t compared.'
      : 'Nothing found in it.',
  ];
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
  /** Left in, and yet past what one request replaces. */
  isOver?: true;
  /** The component it is already. */
  made?: string;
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
  const all = [...rows.values()];
  const chosen = new Set(chosenRows(all).map((r) => r.key));
  return all.map((r) => (r.isIn && !chosen.has(r.key) ? { ...r, isOver: true } : r));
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

/** What is said of how many there are. Only a page that says where each is written tells places from one loop's rows. */
export function adviceFor(matches: readonly MatchRead[]): string | null {
  const places = placesOf(matches);
  if (!places) return null;
  const many = `${places} ${places === 1 ? 'place' : 'places'}`;
  const helps = places < 3 ? ' A component helps most from three.' : '';
  if (matches.every((m) => m.source)) return helps ? `Used in ${many}.${helps}` : null;
  return `Found in ${many} on the board.${helps}`;
}

/** Said beside the button, since the field that says why may be scrolled out of view. */
export function namesText(varies: readonly VariesRow[]): string | null {
  const bad = varies.filter((v) => v.problem).length;
  if (!bad) return null;
  return bad === 1 ? 'A prop’s name can’t be used.' : `${bad} props’ names can’t be used.`;
}

/** What varies as a request has it: one that is no prop goes by what the page calls it. */
const sentVaries = ({ key: _, place: __, problem: ___, pageName, chosen, ...v }: VariesRow): Varies => ({
  ...v,
  ...(v.on ? chosen && { chosen } : { name: pageName }),
  values: v.values.slice(0, MAX_EXAMPLES),
});

/** Said beside the button: what these screens have isn't in the list, so it isn't in the request. */
export const unansweredText = (screens: number): string | null =>
  screens
    ? `${screens} ${screens === 1 ? 'screen hasn’t answered. Its' : 'screens haven’t answered. Their'} matches won’t be replaced.`
    : null;

export function requestOf(
  name: string,
  varies: VariesRow[],
  rows: MatchRow[],
  looks: LookVaries[] = [],
): Omit<MakeRequest, 'key'> {
  return {
    name,
    varies: varies.map(sentVaries),
    replace: chosenRows(rows).map(
      ({ page, selector, read }): Replaced => ({ page, selector, ...(read.source && { source: read.source }) }),
    ),
    ...(looks.length > 0 && { looks: looks.map((l) => l.line) }),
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
  /** How the matches' own look differs, for Claude to keep. */
  looks: LookVaries[];
  setVaries: (key: string, on: boolean) => void;
  /** Call a prop something else. */
  setProp: (key: string, name: string) => void;
  rows: MatchRow[];
  /** Leave a match out, or put it back. */
  setRow: (row: MatchRow, isIn: boolean) => void;
  /** Why not every match is here, when there are too many. */
  more: string | null;
  /** Screens whose matches aren't among them. */
  unanswered: string | null;
  /** Why there is nothing to send yet, or at all. */
  missing: string | null;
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
