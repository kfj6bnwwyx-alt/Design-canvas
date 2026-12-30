import { useEffect, useRef, useState } from 'react';
import { isOpenTurn, type Turn } from '../shared/claude.ts';
import type { MakeRequest, MatchRef } from '../shared/makeComponent.ts';
import type { MovedRow } from './movedCheck.ts';
import { type CheckDoors, type Found, findOut, lookAt, type MadeLook, parseLooks, startOver } from './movedRun.ts';
import { useLatest } from './useLatest.ts';

/** How long a request the server has just taken may be missing from what it says is asked, in ms. */
export const UNSEEN_FOR = 5000;

const keyFor = (project: string | null) => `canvas:made:${project ?? ''}`;

/** What is said of a component Claude made, once its run is over. */
export interface MadeNotice {
  /** `MakeRequest.key`: one for each component asked for, until it's dismissed. */
  key: string;
  name: string;
  /** How its run ended, when it wasn't by finishing. */
  ended: 'stopped' | 'failed' | null;
  /** Null while still looking. */
  found: Found | null;
}

export interface MovedCheckApi {
  /** How the places look now, before Claude is asked. */
  look: (
    make: Pick<MakeRequest, 'key' | 'name' | 'replace'>,
    plan: { frameId: string; refs: MatchRef[] }[],
  ) => Promise<MadeLook>;
  /** Claude was asked: look again when that run is over. */
  keep: (look: MadeLook) => void;
  notices: MadeNotice[];
  goTo: (row: MovedRow) => void;
  dismiss: (key: string) => void;
}

interface Options {
  turns: Turn[];
  /** The server has said what turns there are. */
  heard: boolean;
  project: string | null;
  doors: CheckDoors;
  goTo: (row: MovedRow) => void;
}

/** What to do about a component asked for, by its turn: null for a turn that isn't there. */
type Next = 'wait' | 'over' | 'drop';
interface Known {
  queued: boolean;
  ran: boolean;
}

function nextFor(turn: Turn | undefined, known: Known, age: number): Next {
  if (turn && isOpenTurn(turn)) return 'wait';
  // Taken off the queue, or stopped in it: nothing was made.
  if (known.queued && !known.ran && turn?.status !== 'done' && turn?.status !== 'failed') return 'drop';
  // The server's word of it may still be on its way.
  return turn || known.ran || age >= UNSEEN_FOR ? 'over' : 'wait';
}

/** What is known of its turn once this has been heard of it too. */
const knowing = (was: Known, turn: Turn | undefined): Known => ({
  queued: was.queued || turn?.status === 'queued',
  ran: was.ran || turn?.status === 'running',
});

const endedAs = (turn: Turn | undefined): MadeNotice['ended'] =>
  turn?.status === 'stopped' || turn?.status === 'failed' ? turn.status : null;

/** The looks taken as components were asked for, kept for the tab, each project's apart. */
function useKeptLooks(project: string | null) {
  const read = () => ({ project, looks: parseLooks(sessionStorage.getItem(keyFor(project))) });
  const [kept, setKept] = useState(read);
  // The project is only known once the server has said.
  if (kept.project !== project) setKept(read());
  useEffect(() => {
    try {
      if (kept.looks.length) sessionStorage.setItem(keyFor(kept.project), JSON.stringify(kept.looks));
      else sessionStorage.removeItem(keyFor(kept.project));
    } catch {
      // Full or refused: they are kept for this load of the tab only.
    }
  }, [kept]);
  const change = (how: (looks: MadeLook[]) => MadeLook[]) => setKept((was) => ({ ...was, looks: how(was.looks) }));
  return [kept.looks, change] as const;
}

/**
 * The looking itself: a request that waited is measured again as its run starts, and once a run is over its places are
 * looked at, one component's after another's, since two would load the same pages again under each other.
 */
function useLooking(doors: CheckDoors, change: (how: (looks: MadeLook[]) => MadeLook[]) => void) {
  const at = useLatest(doors);
  const [notices, setNotices] = useState<MadeNotice[]>([]);
  const starts = useRef(new Map<string, Promise<MadeLook>>());
  const checking = useRef(new Set<string>());
  const last = useRef<Promise<unknown>>(Promise.resolve());

  const start = (look: MadeLook, sawStart: boolean): Promise<MadeLook> => {
    const had = starts.current.get(look.key);
    if (had) return had;
    const again = startOver(look, at.current, sawStart);
    starts.current.set(look.key, again);
    void again.then((now) => change((all) => all.map((l) => (l.key === look.key ? now : l))));
    return again;
  };
  const check = async (look: MadeLook, ended: MadeNotice['ended']) => {
    const { key, name } = look;
    checking.current.add(key);
    setNotices((all) => [...all, { key, name, ended, found: null }]);
    const looked = last.current.then(async () =>
      findOut(await (look.waited ? start(look, false) : (starts.current.get(key) ?? look)), at.current),
    );
    last.current = looked;
    const found = await looked;
    setNotices((all) => all.map((n) => (n.key === key ? { ...n, found } : n)));
    // Kept until now, so that a tab loaded again meanwhile still looks.
    change((all) => all.filter((l) => l.key !== key));
  };
  return {
    notices,
    start,
    check,
    isChecking: (key: string) => checking.current.has(key),
    dismiss: (key: string) => setNotices((all) => all.filter((n) => n.key !== key)),
  };
}

/**
 * Whether anything moved where a component was put (SPEC.md, "Make a component"): the places are measured as Claude is
 * asked and again once its run is over, however it ended, and what came of it is a notice over the board.
 */
export function useMovedCheck({ turns, heard, project, doors, goTo }: Options): MovedCheckApi {
  const [looks, setLooks] = useKeptLooks(project);
  const { notices, start, check, isChecking, dismiss } = useLooking(doors, setLooks);
  const [tick, setTick] = useState(0);
  const known = useRef(new Map<string, Known>());
  const at = useLatest(doors);

  const edit = (key: string, to: Partial<MadeLook>) =>
    setLooks((all) => all.map((l) => (l.key === key ? { ...l, ...to } : l)));
  const follow = (look: MadeLook) => {
    if (isChecking(look.key)) return;
    const turn = turns.find((t) => t.making === look.key);
    const was = known.current.get(look.key) ?? { queued: false, ran: false };
    const now = knowing(was, turn);
    known.current.set(look.key, now);
    if (now.queued && !was.queued) edit(look.key, { waited: true });
    // What it waited behind may have changed the places: how they look as it starts is what counts.
    if (now.ran && !was.ran && (look.waited || now.queued)) void start(look, was.queued);
    const next = nextFor(turn, now, at.current.now() - look.sentAt);
    if (next === 'over') void check(look, endedAs(turn));
    if (next === 'drop') setLooks((all) => all.filter((l) => l.key !== look.key));
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the turns; the rest is as it is then
  useEffect(() => {
    if (heard) for (const look of looks) follow(look);
  }, [heard, turns, looks, tick]);
  useEffect(() => {
    if (!looks.length) return;
    const timer = setTimeout(() => setTick((n) => n + 1), UNSEEN_FOR);
    return () => clearTimeout(timer);
  }, [looks]);

  return {
    look: async (make, plan) => ({
      key: make.key,
      name: make.name,
      asked: make.replace.map(({ page, selector }) => ({ page, selector })),
      // Before they are read: a change while they are is one since.
      sentAt: at.current.now(),
      screens: await lookAt(plan, at.current),
    }),
    keep: (look) => setLooks((all) => [...all, look]),
    notices,
    goTo,
    dismiss,
  };
}
