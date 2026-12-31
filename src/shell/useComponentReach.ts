// The switch under a selected element of a certain component: a change to the component everywhere, or to this one
// place. It says which component the element is in (reachStore.ts) for edits made to it, has the screens count the
// component, and puts what is learnt on the element's unsent edits.

import { useEffect, useState, useSyncExternalStore } from 'react';
import type { EditPages } from '../model/editPages.ts';
import type { TrackedEdit } from '../model/edits.ts';
import type { ComponentDetail, Owner } from '../shared/components.ts';
import type { ComponentReach } from '../shared/edit.ts';
import { parseSourcePlace } from '../shared/sourcePlace.ts';
import type { Inspectors } from './bridge.ts';
import { askComponent } from './componentsAsk.ts';
import { ofCountable } from './instanceCounts.ts';
import { askingFor, reachCounts, reachStore } from './reachStore.ts';
import { type SwitchOn, standsAt, switchNote, switchOn } from './reachSwitch.ts';
import { type ReachWords, reachWords } from './reachWords.ts';
import type { ElementSelection } from './selection.ts';
import { snapshotStore } from './snapshotStore.ts';
import type { OwnerAnswer } from './useOwner.ts';

/** How often a count still coming in is asked for again. */
const LOOK_AGAIN = 1000;

export interface ReachSwitchModel {
  words: ReachWords;
  reach: ComponentReach['reach'];
  /** What the switch says of the change it acts on. */
  note: string | null;
  /** The element that change was made on, for a reset: another instance's, where theirs is one change. */
  madeOn: string | null;
  choose: (reach: ComponentReach['reach']) => void;
}

export interface ReachEdits {
  list: TrackedEdit[];
  pages: EditPages;
  groupOf: (frameId: string) => string;
  setReach: (elementId: string, reach: ComponentReach['reach'], subject?: Omit<ComponentReach, 'reach'>) => void;
  stampReach: (elementId: string, said: ComponentReach, source?: string | null) => void;
  isVerified: (t: TrackedEdit) => boolean;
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
  const counted = detail && key === reachCounts.key();
  // As the component's own page says it, where not every one can be told.
  const on = counted ? ofCountable(reachCounts.summary(o.frames, standing), detail.countable) : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked for each element, and again while screens are to say
  useEffect(() => {
    if (!detail || !selected || key === null) return reachCounts.stop();
    const { file, line: from, end: to, uses: users } = detail;
    if (key !== reachCounts.key()) reachCounts.start(key, { file, from, to, users });
    const ask = reachCounts.ask();
    if (!ask) return;
    const written = askingFor(selected.el.id, detail);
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

const NONE: SwitchOn = { elsewhere: false, done: false };

/** The edit the switch acts on. */
function onOf(edits: ReachEdits, selected: ElementSelection | null): SwitchOn {
  if (!selected) return NONE;
  const { el, frameId } = selected;
  return switchOn(edits.list, el, edits.groupOf(frameId), edits.pages, edits.isVerified, reachStore.chosen(el.id));
}

/**
 * An edit made before the component was known, before a page said where it is used, or before the code moved under it is
 * told that.
 */
function useStamp(
  edits: ReachEdits,
  { edit, elsewhere }: SwitchOn,
  said: ComponentReach | undefined,
  source: string | null | undefined,
) {
  const own = elsewhere ? undefined : edit;
  const known = said && [source, said.name, said.line, said.end, said.usedIn, said.inList];
  const stamp = own && known ? JSON.stringify([own.edit.id, ...known]) : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each thing learnt of an edit, so undo isn't fought
  useEffect(() => {
    if (own && said) edits.stampReach(own.elementId, said, source);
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

  const acts = onOf(edits, selected);
  const said = el ? reachStore.reachOf(el) : undefined;
  useStamp(edits, acts, said, el?.source);

  if (!owner || !el) return null;
  const { edit } = acts;
  const reach = standsAt(acts, reachStore.chosen(el.id));
  return {
    words: reachWords({
      name: owner.name,
      uses: owner.uses,
      partial: !!detail?.partial,
      on,
      marked: parseSourcePlace(el.source)?.file === owner.file,
      inList: !!said?.inList,
    }),
    reach,
    note: switchNote(acts, reach, owner.name),
    madeOn: edit?.elementId ?? null,
    choose: (to) => {
      // Of another's change too, this one keeps the choice: its next change may be its own.
      for (const id of new Set([el.id, edit?.elementId ?? el.id])) reachStore.choose(id, to);
      if (!edit || acts.done) return;
      o.checkpoint();
      edits.setReach(edit.elementId, to, said);
    },
  };
}
