// The switch under a selected element of a certain component: a change to the component everywhere, or to this one
// place. It says which component the element is in (reachStore.ts) for edits made to it, has the screens count the
// component, and puts what is learnt on the element's unsent edits.

import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ComponentDetail, Owner } from '../shared/components.ts';
import type { ComponentReach } from '../shared/edit.ts';
import { parseSourcePlace } from '../shared/sourcePlace.ts';
import type { Inspectors } from './bridge.ts';
import { askComponent } from './componentsAsk.ts';
import type { EditPages } from './editPages.ts';
import { findEdit, type TrackedEdit } from './edits.ts';
import { askingFor, reachCounts, reachStore } from './reachStore.ts';
import { type ReachWords, reachWords } from './reachWords.ts';
import type { ElementSelection } from './selection.ts';
import { snapshotStore } from './snapshotStore.ts';
import type { OwnerAnswer } from './useOwner.ts';

/** How often a count still coming in is asked for again. */
const LOOK_AGAIN = 1000;

export interface ReachSwitchModel {
  words: ReachWords;
  reach: ComponentReach['reach'];
  choose: (reach: ComponentReach['reach']) => void;
}

export interface ReachEdits {
  list: TrackedEdit[];
  pages: EditPages;
  groupOf: (frameId: string) => string;
  setReach: (elementId: string, reach: ComponentReach['reach']) => void;
  stampReach: (elementId: string, said: ComponentReach) => void;
}

interface Options {
  owner: OwnerAnswer | null;
  selected: ElementSelection | null;
  inspectors: Pick<Inspectors, 'send'>;
  frames: readonly { id: string }[];
  edits: ReachEdits;
  /** Ends the step of undo's in hand, so the switch is a step of its own. */
  checkpoint: () => void;
}

type ComponentOwner = Extract<Owner, { kind: 'component' }>;

/** The component a live selection is certain to be in. */
function certain(owner: OwnerAnswer | null, selected: ElementSelection | null): ComponentOwner | null {
  if (!selected || selected.snapshot || owner?.owner?.kind !== 'component') return null;
  return owner.owner;
}

/** The component's page as the server has it now, for its lines and who uses it. */
function useDetail(owner: ComponentOwner | null): ComponentDetail | null {
  const [said, setSaid] = useState<ComponentDetail | null>(null);
  const key = owner && [owner.id, owner.declaredAt, owner.uses].join('\n');
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` says which component, and whether its code changed
  useEffect(() => {
    if (!owner) return;
    let here = true;
    void askComponent(owner.id).then((d) => here && d && d !== 'gone' && setSaid(d));
    return () => {
      here = false;
    };
  }, [key]);
  return said && said.id === owner?.id ? said : null;
}

/** Have every screen count the component, the selected one saying where this instance is, until all have said. */
function useCount(detail: ComponentDetail | null, selected: ElementSelection | null, o: Options) {
  useSyncExternalStore(reachCounts.subscribe, reachCounts.version);
  const elementId = selected?.el.id ?? null;
  const key = detail && elementId !== null ? [detail.id, detail.line, detail.end, elementId].join('\n') : null;
  const [tick, setTick] = useState(0);
  const standing = { now: Date.now(), appUp: snapshotStore.isAppUp(), isResting: () => false };
  const on = key !== null && key === reachCounts.key() ? reachCounts.summary(o.frames, standing) : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked for each element, and again while screens are to say
  useEffect(() => {
    if (!detail || !selected || key === null) return reachCounts.stop();
    const { file, line: from, end: to, uses: users, usedIn } = detail;
    if (key !== reachCounts.key()) reachCounts.start(key, { file, from, to, users });
    const ask = reachCounts.ask();
    if (!ask) return;
    const written = usedIn.reduce((sum, u) => sum + u.count, 0);
    askingFor(selected.el.id, written, detail.partial);
    const { selector, text, html } = selected.el;
    for (const f of o.frames) {
      const at = f.id === selected.frameId ? { at: { selector, text, html } } : {};
      o.inspectors.send(f.id, { type: 'count-instances', ask: { ...ask, written }, ...at });
    }
  }, [key, o.frames.length, tick]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `tick` starts the next wait after each one
  useEffect(() => {
    if (!on?.waiting) return;
    const timer = setTimeout(() => setTick((n) => n + 1), LOOK_AGAIN);
    return () => clearTimeout(timer);
  }, [on?.waiting, tick]);
  return on;
}

/** The edit the element's change shows from (`mine`), and that edit where it is this element's own. */
function editsOf(edits: ReachEdits, selected: ElementSelection | null) {
  if (!selected) return {};
  const { el, frameId } = selected;
  const mine = findEdit(edits.list, el, edits.groupOf(frameId), edits.pages);
  const own = mine && (mine.elementId === el.id || mine.edit.element?.selector === el.selector) ? mine : undefined;
  return { mine, own };
}

/** An edit made before the component was known, or before a page said where it is used, is given that. */
function useStamp(edits: ReachEdits, own: TrackedEdit | undefined, said: ComponentReach | undefined) {
  const stamp =
    own && said ? JSON.stringify([own.edit.id, said.name, said.line, said.end, said.usedIn, said.inList]) : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each thing learnt of an edit, so undo isn't fought
  useEffect(() => {
    if (own && said) edits.stampReach(own.elementId, said);
  }, [stamp]);
}

export function useComponentReach(o: Options): ReachSwitchModel | null {
  const { selected, edits } = o;
  useSyncExternalStore(reachStore.subscribe, reachStore.version);
  const owner = certain(o.owner, selected);
  const detail = useDetail(owner);
  const on = useCount(detail, owner ? selected : null, o);
  const el = selected?.el ?? null;
  const end = owner && detail?.line === owner.declaredAt ? detail.end : undefined;
  const subject = owner && {
    name: owner.name,
    file: owner.file,
    line: owner.declaredAt,
    ...(end !== undefined && { end }),
  };
  // While the answer is coming, what was known stands.
  const unsure = !!o.owner && !o.owner.waiting && !owner;
  useEffect(() => {
    if (!el) return;
    if (subject) reachStore.note(el.id, subject);
    else if (unsure) reachStore.note(el.id, null);
  });

  const { mine, own } = editsOf(edits, selected);
  const said = el ? reachStore.reachOf(el) : undefined;
  useStamp(edits, own, said);

  if (!owner || !el) return null;
  const reach = own?.edit.componentReach?.reach ?? reachStore.chosen(el.id) ?? mine?.edit.componentReach?.reach;
  return {
    words: reachWords({
      name: owner.name,
      uses: owner.uses,
      on,
      marked: parseSourcePlace(el.source)?.file === owner.file,
      inList: !!said?.inList,
    }),
    reach: reach ?? 'every',
    choose: (to) => {
      reachStore.choose(el.id, to);
      if (!own) return;
      o.checkpoint();
      edits.setReach(own.elementId, to);
    },
  };
}
