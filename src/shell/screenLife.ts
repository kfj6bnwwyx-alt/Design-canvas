// What the shell keeps for each screen, in one list: what each thing does as the screen's page loads, as it goes, and as
// the screen leaves the board. A new store that holds anything by a screen's id goes in this list, or in the test's list
// of those that don't belong (screenLife.test.ts looks for both). The stores stay where they are; only who calls them is
// here. They run in the order listed.

import { frameHearing } from './frameHearing.ts';
import { type HeldScreens, heldScreens } from './heldScreens.ts';
import { missingFonts } from './missingFonts.ts';
import { restingScreens } from './restingScreens.ts';
import { sheetReads } from './sheetReads.ts';
import { textHolds } from './textHolds.ts';

/**
 * `loaded`: its live page said it's ready. `leaving`: its page is gone or going (sent elsewhere, reloaded, at rest, or
 * no inspector answers), and the screen stays.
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
  removed: Record<never, never>;
}

/** Any moment's: a part whose hook isn't given does nothing. */
interface AnyHooks {
  pointerLeft?: Tell;
  status?: { pageLoaded?: Tell; disconnected?: Tell };
  sizes?: { pageLoaded?: Tell };
  pins?: { pageLoaded?: Tell };
  working?: { pageLoaded?: Tell };
  held?: Pick<HeldScreens, 'set'>;
}

/** The one list. */
export function screenParts(hooks: AnyHooks = {}): PerScreen[] {
  const { status, sizes, pins, working, held = heldScreens } = hooks;
  const letGo: Tell = (id) => held.set(id, false);
  return [
    // What the last page said of itself is over.
    { name: 'sheetReads', on: { loaded: (id) => sheetReads.set(id, null) } },
    { name: 'missingFonts', on: { loaded: (id) => missingFonts.set(id, null) } },
    // A page that's reloaded under the pointer never said it left.
    { name: 'pointer', on: { loaded: hooks.pointerLeft } },
    // Kept as its page goes: a load that was asked for waits for the typing to be saved.
    { name: 'textHolds', on: { loaded: (id) => textHolds.forget(id) } },
    // A new page holds nothing yet, and says so when it does.
    { name: 'heldScreens', on: { loaded: letGo, leaving: letGo } },
    { name: 'status', on: { loaded: status?.pageLoaded, leaving: status?.disconnected } },
    // A screen that was at rest has its live page again: the snapshot standing for it goes.
    { name: 'restingScreens', on: { loaded: (id) => restingScreens.pageLoaded(id) } },
    { name: 'frameHearing', on: { loaded: (id) => frameHearing.heard(id) } },
    { name: 'sizes', on: { loaded: sizes?.pageLoaded } },
    { name: 'pins', on: { loaded: pins?.pageLoaded } },
    { name: 'working', on: { loaded: working?.pageLoaded } },
  ];
}

/** Say what happened to a screen, with what this moment needs of the hooks. */
export function tellScreen<M extends ScreenMoment>(moment: M, frameId: string, hooks: HookParts[M]): void {
  screenLife(screenParts(hooks))(moment, frameId);
}
