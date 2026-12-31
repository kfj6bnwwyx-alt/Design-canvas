import { useEffect, useRef, useState } from 'react';
import { frameLabel } from '../model/board.ts';
import type { AskRequest, Turn } from '../shared/claude.ts';
import { type SheetPlan, sheetAt } from '../shared/componentSheet.ts';
import { checkOption, type OptionDoors, type OptionFound, type Picked, parsePicked } from './optionRun.ts';
import { type PickPlan, pickTarget } from './options.ts';
import { useLatest } from './useLatest.ts';
import { endedAs, type Known, knowing, type MadeNotice, nextFor, UNSEEN_FOR } from './useMovedCheck.ts';

const keyFor = (project: string | null) => `canvas:picked:${project ?? ''}`;

/** What is said of a component changed to look like an option, once its run is over. */
export interface PickedNotice extends Pick<MadeNotice, 'key' | 'name' | 'ended'> {
  /** Null while still looking. */
  found: OptionFound | null;
}

export interface OptionCheckApi {
  /** Has the component changed for every use, and looks at its sheet once that's done. */
  change: (plan: PickPlan) => Promise<void>;
  notices: PickedNotice[];
  dismiss: (key: string) => void;
}

interface Options {
  turns: Turn[];
  /** The server has said what turns there are. */
  heard: boolean;
  project: string | null;
  doors: OptionDoors;
  ask: (request: AskRequest) => Promise<boolean>;
  plan: (component: string) => Promise<SheetPlan | null>;
}

/** Those asked for and not yet told of, kept for the tab, each project's apart. */
function useKept(project: string | null) {
  const read = () => ({ project, list: parsePicked(sessionStorage.getItem(keyFor(project))) });
  const [kept, setKept] = useState(read);
  // The project is only known once the server has said.
  if (kept.project !== project) setKept(read());
  useEffect(() => {
    try {
      if (kept.list.length) sessionStorage.setItem(keyFor(kept.project), JSON.stringify(kept.list));
      else sessionStorage.removeItem(keyFor(kept.project));
    } catch {
      // No room: it is kept for this load of the tab.
    }
  }, [kept]);
  const change = (how: (list: Picked[]) => Picked[]) => setKept((was) => ({ ...was, list: how(was.list) }));
  return [kept.list, change] as const;
}

/** Picking an option of a component: Claude changes the component, and its sheet is compared with the option after. */
export function useOptionCheck({ turns, heard, project, doors, ask, plan }: Options): OptionCheckApi {
  const [list, setList] = useKept(project);
  const [notices, setNotices] = useState<PickedNotice[]>([]);
  const [tick, setTick] = useState(0);
  const known = useRef(new Map<string, Known>());
  const checking = useRef(new Set<string>());
  const last = useRef<Promise<unknown>>(Promise.resolve());
  const at = useLatest(doors);
  const drop = (key: string) => setList((all) => all.filter((p) => p.key !== key));

  const check = async (picked: Picked, ended: MadeNotice['ended']) => {
    const { key, name } = picked;
    checking.current.add(key);
    setNotices((all) => [...all, { key, name, ended, found: null }]);
    // One after another: two would load the same page again under each other.
    const looked = last.current.then(() => checkOption(picked, at.current));
    last.current = looked;
    const found = await looked;
    setNotices((all) => all.map((n) => (n.key === key ? { ...n, found } : n)));
    // Kept until now, so that a tab loaded again meanwhile still looks.
    drop(key);
  };
  const follow = (picked: Picked) => {
    const { key, sentAt } = picked;
    if (checking.current.has(key)) return;
    const turn = turns.find((t) => t.making === key);
    const now = knowing(known.current.get(key) ?? { queued: false, ran: false }, turn);
    known.current.set(key, now);
    const next = nextFor(turn, now, at.current.now() - sentAt);
    if (next === 'over') void check(picked, endedAs(turn));
    if (next === 'drop') drop(key);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the turns; the rest is as it is then
  useEffect(() => {
    if (heard) for (const picked of list) follow(picked);
  }, [heard, turns, list, tick]);
  useEffect(() => {
    if (!list.length) return;
    const timer = setTimeout(() => setTick((n) => n + 1), UNSEEN_FOR);
    return () => clearTimeout(timer);
  }, [list]);

  const change = async ({ source, winner }: PickPlan) => {
    const { component, adds } = winner;
    if (!component) return;
    const key = `pick-${crypto.randomUUID()}`.slice(0, 40);
    const { id, name } = component;
    const path = sheetAt(new URL(source.path, 'http://canvas.invalid').pathname) === null ? null : source.path;
    // The cells as the option was drawn of them: the change may give the sheet others.
    const names = path === null ? [] : ((await plan(id))?.names ?? []);
    const sentAt = at.current.now();
    const isAsked = await ask({
      prompt: `Change ${name} to look like the option “${frameLabel(winner)}”, everywhere it is used`,
      mode: 'change',
      ...pickTarget({ source, winner }),
      component: { key, id, name: '', file: '', cells: [], ...(adds && { adds }) },
    });
    if (isAsked) setList((all) => [...all, { key, component: id, name, optionId: winner.id, path, names, sentAt }]);
  };
  return { change, notices, dismiss: (key) => setNotices((all) => all.filter((n) => n.key !== key)) };
}
