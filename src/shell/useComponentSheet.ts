import { useEffect, useRef, useState } from 'react';
import type { Turn } from '../shared/claude.ts';
import type { SheetCan, SheetPlan } from '../shared/componentSheet.ts';
import { useServerEvent } from './serverEvents.ts';
import { finishSheet, isRunOver, type SheetDoors, type SheetStart, type SheetTarget, startSheet } from './sheetRun.ts';
import { useLatest } from './useLatest.ts';

/** How often a run the server hasn't told of is looked for again, in ms. */
const LOOK_AGAIN = 5000;

/**
 * How showing a sheet went; `left`: the person went elsewhere before Claude was asked for anything; `busy`: Claude is
 * making another one, and one is made at a time.
 */
export type SheetShown = 'shown' | 'failed' | 'left' | 'busy';

export interface ComponentSheetApi {
  /** How a sheet can be shown here; null until it's known. */
  can: SheetCan | null;
  /** What the page of the open component's sheet has, or of them all, where a sheet is a page. */
  plan: SheetPlan | null;
  /** The title of the one Claude is making. */
  making: string | null;
  /** One was pressed, and the project is being read for it. */
  starting: boolean;
  /** The last one asked for is in a new folder that isn't in .gitignore. */
  newFolder: boolean;
  /** One at a time: while one is on its way another press does nothing. `then` always hears how it went, of that one. */
  show: (target: SheetTarget, then?: (how: SheetShown) => void) => void;
  /** Resolves once none is only just being started on: it is on the board by then, or Claude has been asked for it. */
  settled: () => Promise<void>;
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

type Heard = (how: SheetShown) => void;
interface Asked {
  key: string;
  component: string | null;
  title: string;
  at: number;
  /** What hears how it went. */
  hears: Heard[];
}

/** What can be shown, asked as the view shows and again as the code changes, what was known standing meanwhile. */
function useWhatThereIs({ on, showing, open, doors }: Options) {
  const [can, setCan] = useState<SheetCan | null>(null);
  const [plan, setPlan] = useState<{ of: string | null; plan: SheetPlan | null } | null>(null);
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
  // What the app couldn't be asked is asked again for as long as it matters: it may only be starting.
  useEffect(() => {
    if (!wanted || !can?.again) return;
    const timer = setTimeout(() => setChanges((n) => n + 1), LOOK_AGAIN);
    return () => clearTimeout(timer);
  }, [wanted, can]);
  const isPage = can?.way === 'page';
  // biome-ignore lint/correctness/useExhaustiveDependencies: `changes` says the code has changed since it was asked
  useEffect(() => {
    if (!wanted || !isPage) return;
    let here = true;
    void at.current.plan(open).then((said) => here && setPlan({ of: open, plan: said }));
    return () => {
      here = false;
    };
  }, [wanted, isPage, open, changes]);
  return { can, plan: isPage && plan?.of === open ? plan.plan : null, lookAgain: () => setChanges((n) => n + 1) };
}

/** Whether one is being started on, and what waits for that to be over and drawn. */
function useStarting() {
  const [starting, setStarting] = useState(false);
  const [ends, setEnds] = useState(0);
  const isOn = useRef(false);
  const waiting = useRef<(() => void)[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once what came of it is on the board
  useEffect(() => {
    if (isOn.current) return;
    for (const go of waiting.current.splice(0)) go();
  }, [ends]);
  const start = () => {
    isOn.current = true;
    setStarting(true);
  };
  const end = () => {
    isOn.current = false;
    setStarting(false);
    setEnds((n) => n + 1);
  };
  const settled = (): Promise<void> =>
    isOn.current ? new Promise<void>((go) => waiting.current.push(go)) : Promise.resolve();
  return { starting, start, end, settled, isStarting: () => isOn.current };
}

/** Component sheets (SPEC.md): shown from the Components view, and put on the board once Claude has written the page. */
export function useComponentSheet(options: Options): ComponentSheetApi {
  const { showing, open, turns, heard, doors } = options;
  const { lookAgain, ...there } = useWhatThereIs(options);
  const [asked, setAsked] = useState<Asked | null>(null);
  // As it is now, for one that waited since an earlier render.
  const making = useRef<Asked | null>(null);
  const { starting, start, end, settled, isStarting } = useStarting();
  const [newFolder, setNewFolder] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const at = useLatest(doors);

  // Leaving what it was pressed on is a change of mind, as long as Claude hasn't been asked.
  const pressed = useRef(0);
  // Once it is being asked it goes on: its screen is to be added wherever the person has gone.
  const isAsking = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: as either changes
  useEffect(() => {
    pressed.current++;
    if (!isAsking.current) end();
  }, [showing, open]);

  const ended = ({ said, asked: title }: SheetStart, then: Heard) => {
    end();
    if (said) setNotice(said);
    // Where Claude was asked, it is told once the run is over.
    if (!title) then(said ? 'failed' : 'shown');
  };

  /** Hears of the one being made, where that is the one it wants. */
  const join = (going: Asked, target: SheetTarget, then: Heard) => {
    if (going.component !== (target?.id ?? null)) return then('busy');
    going.hears.push(then);
  };

  const show = async (target: SheetTarget, waits?: Heard) => {
    if (isStarting() && !waits) return;
    while (isStarting()) await settled();
    const then = waits ?? (() => {});
    if (making.current) return join(making.current, target, then);
    const one = ++pressed.current;
    const key = `sheet-${crypto.randomUUID()}`.slice(0, 40);
    setNotice(null);
    setNewFolder(false);
    start();
    const from = Date.now();
    const ask: SheetDoors['ask'] = (request) => {
      isAsking.current = true;
      return at.current.ask(request);
    };
    const got = await startSheet(target, key, { ...at.current, ask }, () => pressed.current === one);
    const wasAsked = isAsking.current;
    isAsking.current = false;
    setNewFolder(got.newFolder === true);
    if (got.asked) {
      making.current = { key, component: target?.id ?? null, title: got.asked, at: from, hears: [then] };
      setAsked(making.current);
    }
    if (pressed.current !== one && !wasAsked) return then('left');
    ended(got, then);
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the turns; the rest is as it is then
  useEffect(() => {
    if (!asked || !heard) return;
    const turn = turns.find((t) => t.making === asked.key);
    if (!isRunOver(turn, Date.now() - asked.at)) return;
    making.current = null;
    setAsked(null);
    // Writes in a hidden folder aren't heard as the project's code changing.
    lookAgain();
    void finishSheet(asked.component, asked.title, turn?.status, at.current).then((said) => {
      setNotice(said);
      // A run the person stopped stops what was to come of it too.
      for (const then of asked.hears) then(said === null && turn?.status === 'done' ? 'shown' : 'failed');
    });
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
    newFolder,
    show: (target, then) => void show(target, then),
    settled,
    notice,
    dismiss: () => setNotice(null),
  };
}
