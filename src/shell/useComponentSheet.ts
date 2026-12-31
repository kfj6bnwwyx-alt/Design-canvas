import { useEffect, useRef, useState } from 'react';
import type { Turn } from '../shared/claude.ts';
import type { SheetCan, SheetPlan } from '../shared/componentSheet.ts';
import { useServerEvent } from './serverEvents.ts';
import { finishSheet, isRunOver, type SheetDoors, type SheetTarget, startSheet } from './sheetRun.ts';
import { useLatest } from './useLatest.ts';

/** How often a run the server hasn't told of is looked for again, in ms. */
const LOOK_AGAIN = 5000;

export interface ComponentSheetApi {
  /** How a sheet can be shown here; null until it's known. */
  can: SheetCan | null;
  /** What the open component's page of cells has, where a sheet is a page. */
  plan: SheetPlan | null;
  /** The title of the one Claude is making. */
  making: string | null;
  /** One was pressed, and the project is being read for it. */
  starting: boolean;
  show: (target: SheetTarget) => void;
  notice: string | null;
  dismiss: () => void;
}

interface Options {
  on: boolean;
  /** The Components view shows. */
  showing: boolean;
  /** The component whose page is open. */
  open: string | null;
  turns: Turn[];
  /** The server has said what turns there are. */
  heard: boolean;
  doors: SheetDoors;
}

interface Asked {
  key: string;
  component: string | null;
  title: string;
  at: number;
}

/** What can be shown, asked as the view shows and again as the code changes, what was known standing meanwhile. */
function useWhatThereIs({ on, showing, open, doors }: Options) {
  const [can, setCan] = useState<SheetCan | null>(null);
  const [plan, setPlan] = useState<{ of: string; plan: SheetPlan | null } | null>(null);
  const [changes, setChanges] = useState(0);
  useServerEvent('code-changed', () => setChanges((n) => n + 1));
  const at = useLatest(doors);
  const wanted = on && showing;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `changes` says the code has changed since it was asked
  useEffect(() => {
    if (!wanted) return;
    let here = true;
    void at.current.way().then((said) => here && said && setCan(said));
    return () => {
      here = false;
    };
  }, [wanted, changes]);
  const isPage = can?.way === 'page';
  // biome-ignore lint/correctness/useExhaustiveDependencies: `changes` says the code has changed since it was asked
  useEffect(() => {
    if (!wanted || !isPage || open === null) return;
    let here = true;
    void at.current.plan(open).then((said) => here && setPlan({ of: open, plan: said }));
    return () => {
      here = false;
    };
  }, [wanted, isPage, open, changes]);
  return { can, plan: plan && plan.of === open ? plan.plan : null };
}

/** Component sheets (SPEC.md): shown from the Components view, and put on the board once Claude has written the page. */
export function useComponentSheet(options: Options): ComponentSheetApi {
  const { showing, open, turns, heard, doors } = options;
  const there = useWhatThereIs(options);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const at = useLatest(doors);

  // Leaving what it was pressed on is a change of mind, as long as Claude hasn't been asked.
  const pressed = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: as either changes
  useEffect(() => {
    pressed.current++;
    setStarting(false);
  }, [showing, open]);

  const show = async (target: SheetTarget) => {
    if (asked || starting) return;
    const one = ++pressed.current;
    const key = `sheet-${crypto.randomUUID()}`.slice(0, 40);
    setNotice(null);
    setStarting(true);
    const from = Date.now();
    const got = await startSheet(target, key, at.current, () => pressed.current === one);
    if (got.asked) setAsked({ key, component: target?.id ?? null, title: got.asked, at: from });
    if (pressed.current !== one) return;
    setStarting(false);
    if (got.said) setNotice(got.said);
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the turns; the rest is as it is then
  useEffect(() => {
    if (!asked || !heard) return;
    const turn = turns.find((t) => t.making === asked.key);
    if (!isRunOver(turn, Date.now() - asked.at)) return;
    setAsked(null);
    void finishSheet(asked.component, asked.title, turn?.status, at.current).then(setNotice);
  }, [asked, heard, turns, tick]);
  useEffect(() => {
    if (!asked) return;
    const timer = setInterval(() => setTick((n) => n + 1), LOOK_AGAIN);
    return () => clearInterval(timer);
  }, [asked]);

  return {
    ...there,
    making: asked?.title ?? null,
    starting,
    show: (target) => void show(target),
    notice,
    dismiss: () => setNotice(null),
  };
}
