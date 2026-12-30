import { useEffect, useRef, useState } from 'react';
import { isOpenTurn, type Turn } from '../shared/claude.ts';
import type { MakeRequest, MatchRef } from '../shared/makeComponent.ts';
import type { Moved, MovedRow } from './movedCheck.ts';
import { type CheckDoors, checkMoved, lookAt, type MadeLook, parseLooks } from './movedRun.ts';
import { useLatest } from './useLatest.ts';

/** How long a request the server has just taken may be missing from what it says is asked, in ms. */
export const UNSEEN_FOR = 5000;

const keyFor = (project: string | null) => `canvas:made:${project ?? ''}`;

/** What is said of a component Claude made, once its run is over. */
export interface MadeNotice {
  name: string;
  /** Still looking. */
  checking: boolean;
  /** How its run ended, when it wasn't by finishing. */
  ended: 'stopped' | 'failed' | null;
  /** Null for no change to the code, so nothing to compare. */
  got: Moved | null;
}

export interface MovedCheckApi {
  /** How the places look now, before Claude is asked. */
  look: (make: MakeRequest, plan: { frameId: string; refs: MatchRef[] }[]) => Promise<MadeLook>;
  /** Claude was asked: look again when that run is over. */
  keep: (look: MadeLook) => void;
  notice: MadeNotice | null;
  goTo: (row: MovedRow) => void;
  dismiss: () => void;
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
 * Whether anything moved where a component was put (SPEC.md, "Make a component"): the places are measured as Claude is
 * asked and again once its run is over, however it ended, and what came of it is a notice over the board.
 */
export function useMovedCheck({ turns, heard, project, doors, goTo }: Options): MovedCheckApi {
  const [looks, setLooks] = useKeptLooks(project);
  const [notice, setNotice] = useState<MadeNotice | null>(null);
  const [tick, setTick] = useState(0);
  const known = useRef(new Map<string, Known>());
  const at = useLatest(doors);

  /** What it waited behind may have changed the places: how they look as it starts is what counts. */
  const lookAgain = async (look: MadeLook) => {
    const plan = look.screens.map(({ frameId, matches }) => ({ frameId, refs: matches }));
    const screens = await lookAt(plan, at.current.read);
    const again = look.screens.map((s) => screens.find((now) => now.frameId === s.frameId) ?? s);
    setLooks((all) => all.map((l) => (l.key === look.key ? { ...l, screens: again } : l)));
  };
  const check = async (look: MadeLook, ended: MadeNotice['ended']) => {
    const said = { name: look.name, ended };
    setNotice({ ...said, checking: true, got: null });
    const got = await checkMoved(look, at.current);
    setNotice({ ...said, checking: false, got });
  };

  const follow = (look: MadeLook) => {
    const turn = turns.find((t) => t.making === look.key);
    const was = known.current.get(look.key) ?? { queued: false, ran: false };
    const now = { queued: was.queued || turn?.status === 'queued', ran: was.ran || turn?.status === 'running' };
    known.current.set(look.key, now);
    if (now.queued && now.ran && !was.ran) void lookAgain(look);
    const next = nextFor(turn, now, at.current.now() - look.sentAt);
    if (next === 'wait') return;
    known.current.delete(look.key);
    setLooks((all) => all.filter((l) => l.key !== look.key));
    if (next === 'over') void check(look, endedAs(turn));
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
      screens: await lookAt(plan, at.current.read),
      sentAt: at.current.now(),
    }),
    keep: (look) => setLooks((all) => [...all, look]),
    notice,
    goTo,
    dismiss: () => setNotice(null),
  };
}
