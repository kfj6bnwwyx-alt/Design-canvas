// What the shell keeps for each screen, in one list: what each thing does as the screen's page loads, as it goes, and as
// the screen leaves the board. A new store that holds anything by a screen's id goes in this list, or in the test's list
// of those that don't belong (screenLife.test.ts looks for both). The stores stay where they are; only who calls them is
// here. They run in the order listed.

import { boardWheel } from './boardWheel.ts';
import { clickAgain } from './clickAgain.ts';
import { firstAddresses } from './firstAddresses.ts';
import { frameHearing } from './frameHearing.ts';
import { type HeldScreens, heldScreens } from './heldScreens.ts';
import { instanceCounts } from './instanceCounts.ts';
import { lateMoves } from './lateMoves.ts';
import { menuPicks } from './menuPicks.ts';
import { missingFonts } from './missingFonts.ts';
import { nudges } from './nudges.ts';
import { placedInstances } from './placedInstances.ts';
import { reachCounts } from './reachStore.ts';
import { restingScreens } from './restingScreens.ts';
import { sharpener } from './restingSharpen.ts';
import { screenComments, screenKeys, screenPresses } from './screenFocus.ts';
import { screenHover } from './screenHover.ts';
import { selectionRects } from './selectionRect.ts';
import { sheetReads } from './sheetReads.ts';
import { similarCounts } from './similarCounts.ts';
import { snapshotStore } from './snapshotStore.ts';
import { snapshotTrail } from './snapshotTrail.ts';
import { snapshotWindows } from './snapshotWindows.ts';
import { styleChanges } from './styleChanges.ts';
import { textHolds } from './textHolds.ts';

/**
 * `loaded`: its live page said it's ready. `leaving`: its page is gone or going (sent elsewhere, reloaded, at rest, or
 * no inspector answers), and the screen stays. `removed`: the screen has left the board, whatever took it off, and one
 * undo brings back starts as a new one does.
 */
export type ScreenMoment = 'loaded' | 'leaving' | 'removed';

type Tell = (frameId: string) => void;

export interface PerScreen {
  name: string;
  on: Partial<Record<ScreenMoment, Tell>>;
}

/** Tells every part of a moment in a screen's life, in the list's order. */
export function screenLife(parts: PerScreen[]): (moment: ScreenMoment, frameId: string) => void {
  return (moment, frameId) => {
    for (const { on } of parts) on[moment]?.(frameId);
  };
}

/** What the shell's hooks keep for screens in their own state, which only they can reach: what each moment needs of them. */
export interface HookParts {
  loaded: {
    /** The pointer isn't over the screen's page as far as is known. */
    pointerLeft: Tell;
    status: { pageLoaded: Tell };
    sizes: { pageLoaded: Tell };
    pins: { pageLoaded: Tell };
    working: { pageLoaded: Tell };
    /** For tests: which screens have something held still. */
    held?: Pick<HeldScreens, 'set'>;
  };
  leaving: { status: { disconnected: Tell } };
  removed: {
    pointerLeft: Tell;
    status: { forget: Tell };
    sizes: { forget: Tell };
    pins: { pageLoaded: Tell };
    working: { pageLoaded: Tell };
    tokenReads: { forget: Tell };
    inspectors: { forget: Tell };
  };
}

/** Any moment's: a part whose hook isn't given does nothing. */
interface AnyHooks {
  pointerLeft?: Tell;
  status?: { pageLoaded?: Tell; disconnected?: Tell; forget?: Tell };
  sizes?: { pageLoaded?: Tell; forget?: Tell };
  pins?: { pageLoaded?: Tell };
  working?: { pageLoaded?: Tell };
  tokenReads?: { forget?: Tell };
  inspectors?: { forget?: Tell };
  held?: Pick<HeldScreens, 'set'>;
}

/** The one list: what a page's load clears first, then what only goes with the screen. */
export const screenParts = (hooks: AnyHooks = {}): PerScreen[] => [...ofThePage(hooks), ...ofTheScreen(hooks)];

/** What is so of the page a screen has now, and is over with it. */
function ofThePage(hooks: AnyHooks): PerScreen[] {
  const { status, sizes, pins, working, held = heldScreens } = hooks;
  const letGo: Tell = (id) => held.set(id, false);
  const unsaid: Tell = (id) => sheetReads.set(id, null);
  const noneMissing: Tell = (id) => missingFonts.set(id, null);
  const typed: Tell = (id) => textHolds.forget(id);
  return [
    // What the last page said of itself is over.
    { name: 'sheetReads', on: { loaded: unsaid, removed: unsaid } },
    { name: 'missingFonts', on: { loaded: noneMissing, removed: noneMissing } },
    // A page that's reloaded under the pointer never said it left.
    { name: 'pointer', on: { loaded: hooks.pointerLeft, removed: hooks.pointerLeft } },
    // Kept as its page goes: a load that was asked for waits for the typing to be saved.
    { name: 'textHolds', on: { loaded: typed, removed: typed } },
    // A new page holds nothing yet, and says so when it does.
    { name: 'heldScreens', on: { loaded: letGo, leaving: letGo, removed: letGo } },
    { name: 'status', on: { loaded: status?.pageLoaded, leaving: status?.disconnected, removed: status?.forget } },
    // A screen that was at rest has its live page again: the snapshot standing for it goes.
    {
      name: 'restingScreens',
      on: { loaded: (id) => restingScreens.pageLoaded(id), removed: (id) => restingScreens.forget(id) },
    },
    { name: 'frameHearing', on: { loaded: (id) => frameHearing.heard(id), removed: (id) => frameHearing.forget(id) } },
    { name: 'sizes', on: { loaded: sizes?.pageLoaded, removed: sizes?.forget } },
    { name: 'pins', on: { loaded: pins?.pageLoaded, removed: pins?.pageLoaded } },
    { name: 'working', on: { loaded: working?.pageLoaded, removed: working?.pageLoaded } },
  ];
}

/** What outlives a load of the screen's page, or is told of one by itself, and goes only with the screen. */
function ofTheScreen({ tokenReads, inspectors }: AnyHooks): PerScreen[] {
  const goes = (name: string, removed: Tell | undefined): PerScreen => ({ name, on: { removed } });
  return [
    goes('nudges', (id) => nudges.set(id, 0)),
    goes('tokenReads', tokenReads?.forget),
    // Started again by the page's `hello`, which comes before it's ready.
    goes('inspectors', inspectors?.forget),
    goes('styleChanges', (id) => styleChanges.reset(id)),
    // Told of a load with the page's origin and how to answer it (`pageReady`).
    goes('snapshotStore', (id) => snapshotStore.forget(id)),
    goes('snapshotWindows', (id) => snapshotWindows.forget(id)),
    // The way back outlives a load on purpose; sending the screen elsewhere by hand ends it (screenActions.ts).
    goes('snapshotTrail', (id) => snapshotTrail.forget(id)),
    goes('sharpener', (id) => sharpener.forget(id)),
    // Told of the address a page loaded at.
    goes('lateMoves', (id) => lateMoves.forget(id)),
    goes('firstAddresses', (id) => firstAddresses.forget(id)),
    goes('clickAgain', (id) => clickAgain.say(id, null)),
    // Kept by the page's address, so a load of another starts them again.
    goes('placedInstances', (id) => placedInstances.forget(id)),
    // A page is asked again as it loads, and its answer takes the last one's place.
    goes('instanceCounts', (id) => instanceCounts.forget(id)),
    goes('reachCounts', (id) => reachCounts.forget(id)),
    goes('similarCounts', (id) => similarCounts.forget(id)),
    goes('screenKeys', (id) => screenKeys.forget(id)),
    goes('screenPresses', (id) => screenPresses.drop(id)),
    goes('screenComments', (id) => screenComments.drop(id)),
    goes('screenHover', (id) => screenHover.pointerOn(id, false)),
    goes('selectionRects', (id) => selectionRects.forget(id)),
    goes('boardWheel', (id) => boardWheel.forget(id)),
    goes('menuPicks', (id) => menuPicks.forget(id)),
  ];
}

/** Say what happened to a screen, with what this moment needs of the hooks. */
export function tellScreen<M extends ScreenMoment>(moment: M, frameId: string, hooks: HookParts[M]): void {
  screenLife(screenParts(hooks))(moment, frameId);
}
