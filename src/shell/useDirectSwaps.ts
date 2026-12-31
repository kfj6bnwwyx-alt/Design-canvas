import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FrameModel } from '../model/board.ts';
import { onPage, type TrackedEdit } from '../model/edits.ts';
import { type DirectAnswer, swapsOf } from '../shared/directSwap.ts';
import type { Edit } from '../shared/edit.ts';
import { useAgentName } from './agentName.ts';
import type { Inspectors } from './bridge.ts';
import { findDirect, writeDirect } from './directApi.ts';
import { loadDirect, saveDirect } from './directSetting.ts';
import {
  alikeOf,
  asOnPage,
  type DirectRow,
  directRow,
  type Look,
  lookKey,
  mayBeDirect,
  whyBlocked,
} from './directSwaps.ts';
import { pageLoads } from './pageLoads.ts';
import { restingScreens } from './restingScreens.ts';
import { useServerEvent } from './serverEvents.ts';
import { snapshotStore } from './snapshotStore.ts';
import { type Described, useDescribe } from './useDescribe.ts';
import { useLatest } from './useLatest.ts';

/** How long edits and code must have been still before the source is looked through, in ms: a value is often stepped. */
const SETTLE = 600;

interface Options {
  /** Whether the server has direct swaps at all. */
  allowed: boolean;
  /** The project's key, which the switch is kept under. */
  project: string | null;
  edits: TrackedEdit[];
  sent: Record<string, Edit>;
  /** Edits waiting for a version to be picked. */
  held: ReadonlySet<string>;
  frames: FrameModel[];
  connected: Record<string, boolean>;
  inspectors: Inspectors;
  /** An agent's run is going or queued. */
  working: boolean;
  say: (text: string) => void;
}

export interface DirectSwapsApi {
  /** The server lets the canvas write; without it there is no switch. */
  allowed: boolean;
  on: boolean;
  toggle: () => void;
  /** What an edit's row says; null for nothing. */
  rowOf: (t: TrackedEdit) => DirectRow | null;
  /** Write one edit, as the person's click on its row asks. */
  apply: (t: TrackedEdit) => void;
}

/** The person's switch for this project, as their browser has it. */
function useSetting(project: string | null, allowed: boolean) {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(project !== null && loadDirect(project)), [project]);
  const toggle = () => {
    if (project) saveDirect(project, !on);
    setOn(!on);
  };
  return { on: on && allowed, toggle };
}

/** The screens that show an edit's page: those with the page there to ask, and whether any has just a copy of it. */
function useShown(frames: FrameModel[], connected: Record<string, boolean>) {
  const resting = useSyncExternalStore(restingScreens.subscribe, restingScreens.all);
  return (t: TrackedEdit) => {
    const showing = frames.filter((f) => !f.variant && onPage(t, f.path));
    const live = showing.find((f) => connected[f.id] && !Object.hasOwn(resting, f.id));
    return { live, shown: live ? 'live' : showing.length ? 'snapshot' : 'nowhere' } as const;
  };
}

/**
 * Having the canvas write an edit that is only class swaps (SPEC.md section 6b): where each would go, asked once the
 * edits and the code are still, and the write itself. Nothing is asked while the person's switch is off.
 */
export function useDirectSwaps(o: Options): DirectSwapsApi & { onDescribed: (msg: Described) => void } {
  const { on, toggle } = useSetting(o.project, o.allowed);
  const agent = useAgentName();
  const appUp = useSyncExternalStore(snapshotStore.subscribe, () => snapshotStore.isAppUp());
  const shownIn = useShown(o.frames, o.connected);
  const { snapshotOf, onDescribed } = useDescribe(o.inspectors, 'w');
  const [looks, setLooks] = useState<Record<string, Look>>({});
  const [codeTurn, setCodeTurn] = useState(0);
  const [writing, setWriting] = useState<string | null>(null);
  useServerEvent('code-changed', () => setCodeTurn((n) => n + 1), on);

  const candidates = on ? o.edits.filter((t) => mayBeDirect(t, o.sent[t.edit.id], o.held)) : [];
  const blockedFor = (t: TrackedEdit) => whyBlocked({ appUp, shown: shownIn(t).shown, working: o.working, agent });

  /** What the source is to be asked, each with all that could change its answer. */
  const wanted = candidates.flatMap((t) => {
    const { live } = shownIn(t);
    if (!live || blockedFor(t)) return [];
    return [{ t, frameId: live.id, stamp: [lookKey(t), live.id, pageLoads.count(live.id), codeTurn].join(' ') }];
  });
  const latest = useLatest({ wanted, shownIn, blockedFor });
  /** The stamp each edit was last looked for with. */
  const asked = useRef(new Map<string, string>());
  const round = useRef(0);

  const answered = (t: TrackedEdit, answer: DirectAnswer, alike: number) =>
    setLooks((all) => ({ ...all, [t.edit.id]: { key: lookKey(t), answer, alike } }));

  /** The edit with its element as it is on the page, or null when the page doesn't have it. */
  const fresh = async (t: TrackedEdit, frameId: string) => {
    if (!t.edit.element) return null;
    const el = await snapshotOf(frameId, t.edit.element);
    return el && { edit: asOnPage(t.edit, el), el };
  };

  const look = async ({ t, frameId, stamp }: (typeof wanted)[number]) => {
    const now = await fresh(t, frameId);
    if (!now) return;
    const swaps = swapsOf(now.edit);
    const answer: DirectAnswer | null =
      'refused' in swaps ? { refused: { reason: swaps.refused, why: '', count: 0 } } : await findDirect(now.edit);
    if (!answer) return;
    asked.current.set(t.edit.id, stamp);
    answered(t, answer, alikeOf(now.el, answer));
  };

  /** One after another, and given up for a newer round. */
  const lookAll = async () => {
    const mine = ++round.current;
    for (const w of latest.current.wanted) {
      if (mine !== round.current) return;
      if (asked.current.get(w.t.edit.id) !== w.stamp) await look(w);
    }
  };

  const stamps = wanted.map((w) => `${w.t.edit.id} ${w.stamp}`).join('\n');
  // biome-ignore lint/correctness/useExhaustiveDependencies: `stamps` stands for what is wanted; the rest is read as it is by then
  useEffect(() => {
    if (!stamps) return;
    const timer = setTimeout(() => void lookAll(), SETTLE);
    return () => clearTimeout(timer);
  }, [stamps]);

  const write = async (t: TrackedEdit) => {
    const { live } = latest.current.shownIn(t);
    const now = live && (await fresh(t, live.id));
    if (!now) return o.say("The element isn't on the page any more, so nothing was written.");
    const answer = await writeDirect(now.edit);
    if (!answer) o.say('The canvas server didn’t answer, so look at the file before trying again.');
    else if ('refused' in answer) answered(t, answer, alikeOf(now.el, answer));
  };

  const apply = (t: TrackedEdit) => {
    if (!on || writing !== null || latest.current.blockedFor(t)) return;
    setWriting(t.edit.id);
    void write(t).finally(() => setWriting(null));
  };

  return {
    allowed: o.allowed,
    on,
    toggle,
    rowOf: (t) => {
      if (!candidates.includes(t)) return null;
      const busy = writing === null ? null : 'A change is being written';
      return directRow(t, looks[t.edit.id], blockedFor(t) ?? busy);
    },
    apply,
    onDescribed,
  };
}
