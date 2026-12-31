import { useEffect, useRef, useState } from 'react';
import type { Turn } from '../shared/claude.ts';
import type { SheetCan, SheetPlan } from '../shared/componentSheet.ts';
import { useServerEvent } from './serverEvents.ts';
import { finishSheet, isRunOver, type SheetDoors, type SheetStart, type SheetTarget, startSheet } from './sheetRun.ts';
import { useLatest } from './useLatest.ts';

/** How often a run the server hasn't told of is looked for again, in ms. */
const LOOK_AGAIN = 5000;

/** How showing a sheet went; `left`: the person went elsewhere before Claude was asked for anything. */
export type SheetShown = 'shown' | 'failed' | 'left';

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
  /** `then` hears how it went, unless one is on its way already. */
  show: (target: SheetTarget, then?: (how: SheetShown) => void) => void;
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
  then: (how: SheetShown) => void;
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

/** Component sheets (SPEC.md): shown from the Components view, and put on the board once Claude has written the page. */
export function useComponentSheet(options: Options): ComponentSheetApi {
  const { showing, open, turns, heard, doors } = options;
  const { lookAgain, ...there } = useWhatThereIs(options);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [starting, setStarting] = useState(false);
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
    if (!isAsking.current) setStarting(false);
  }, [showing, open]);

  const ended = ({ said, asked: title }: SheetStart, then: Asked['then']) => {
    setStarting(false);
    if (said) setNotice(said);
    // Where Claude was asked, it is told once the run is over.
    if (!title) then(said ? 'failed' : 'shown');
  };

  const show = async (target: SheetTarget, then: Asked['then'] = () => {}) => {
    if (asked || starting) return;
    const one = ++pressed.current;
    const key = `sheet-${crypto.randomUUID()}`.slice(0, 40);
    setNotice(null);
    setNewFolder(false);
    setStarting(true);
    const from = Date.now();
    const ask: SheetDoors['ask'] = (request) => {
      isAsking.current = true;
      return doors.ask(request);
    };
    const got = await startSheet(target, key, { ...at.current, ask }, () => pressed.current === one);
    const wasAsked = isAsking.current;
    isAsking.current = false;
    setNewFolder(got.newFolder === true);
    if (got.asked) setAsked({ key, component: target?.id ?? null, title: got.asked, at: from, then });
    if (pressed.current !== one && !wasAsked) return then('left');
    ended(got, then);
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the turns; the rest is as it is then
  useEffect(() => {
    if (!asked || !heard) return;
    const turn = turns.find((t) => t.making === asked.key);
    if (!isRunOver(turn, Date.now() - asked.at)) return;
    setAsked(null);
    // Writes in a hidden folder aren't heard as the project's code changing.
    lookAgain();
    void finishSheet(asked.component, asked.title, turn?.status, at.current).then((said) => {
      setNotice(said);
      // A run the person stopped stops what was to come of it too.
      asked.then(said === null && turn?.status === 'done' ? 'shown' : 'failed');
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
    notice,
    dismiss: () => setNotice(null),
  };
}
