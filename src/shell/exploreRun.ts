// Asking for options of a component (SPEC.md "Options of a component"): of its sheet, which goes on the board first, or
// of the selected one where there can be no sheet. Everything it does goes through `ExploreDoors`.

import { DEFAULT_DEVICE } from '../model/viewport.ts';
import type { AskTarget } from '../shared/claude.ts';
import { DEFAULT_WISH } from '../shared/componentOptions.ts';
import { isWhole, type SheetPlan } from '../shared/componentSheet.ts';
import type { Owner } from '../shared/components.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import { NO_ROOM, type SheetDoors, type SheetTarget, sheetScreen } from './sheetRun.ts';

type Component = NonNullable<SheetTarget>;

/** What the person asked for: what to try, and how many. */
export interface Wish {
  what: string;
  count: number;
}

export interface ExploreDoors extends Omit<SheetDoors, 'stories' | 'addStories'> {
  /** The selected element, and the component it is written in where that's known. */
  selected: () => { target: AskTarget; owner: Owner | null } | null;
  /** Waits for a sheet's page to have drawn itself, within reason. */
  drawn: (path: string) => Promise<void>;
}

/** What came of it: something to say, or that the sheet has to be made first. Neither where Claude was asked. */
export interface Explored {
  said?: string;
  sheetFirst?: true;
}

const IN_STORYBOOK = 'Options are drawn of a sheet’s page, which there is none of with Storybook.';

/** Why the board can't take `needed` more screens, or null. */
function whyNoRoom(there: number, needed: number): string | null {
  const room = Math.max(0, MAX_SCREENS - there);
  if (needed <= room) return null;
  if (!room) return NO_ROOM;
  return `The board has room for ${room} more ${room === 1 ? 'screen' : 'screens'}, and this needs ${needed}. Take some off the board first.`;
}

async function ask(id: string, wish: Wish, target: AskTarget, key: string, doors: ExploreDoors): Promise<Explored> {
  await doors.ask({
    prompt: wish.what.trim() || DEFAULT_WISH,
    mode: 'explore',
    count: wish.count,
    target,
    // What it's called and where it is are the server's to say, by its id.
    component: { key, id, name: '', file: '', cells: [] },
  });
  return {};
}

async function ofSheet(
  { id }: Component,
  plan: SheetPlan,
  wish: Wish,
  key: string,
  doors: ExploreDoors,
): Promise<Explored> {
  if (!isWhole(plan)) return { sheetFirst: true };
  const there = sheetScreen(doors.frames(), plan.path);
  if (there) doors.reveal(there);
  else doors.addScreen(plan.path, plan.title);
  await doors.drawn(plan.path);
  const device = there?.device ?? DEFAULT_DEVICE.name;
  return ask(id, wish, { page: plan.path, device, name: plan.title }, key, doors);
}

/** The selected one, where that is this component. */
async function ofSelected(
  { id, name }: Component,
  why: string,
  wish: Wish,
  key: string,
  doors: ExploreDoors,
): Promise<Explored> {
  const { target, owner } = doors.selected() ?? {};
  if (!target?.element || owner?.kind !== 'component' || owner.id !== id) {
    return { said: `${why} Select a ${name} in a screen to draw options of that one.` };
  }
  const full = whyNoRoom(doors.frames().length, wish.count);
  return full ? { said: full } : ask(id, wish, target, key, doors);
}

export async function exploreOptions(
  target: Component,
  wish: Wish,
  key: string,
  doors: ExploreDoors,
): Promise<Explored> {
  const off = doors.noClaude();
  if (off) return { said: `Claude draws the options, and can’t be asked: ${off}` };
  const can = await doors.way();
  if (!can) return { said: 'The canvas couldn’t read the project.' };
  if (can.way !== 'page') {
    const why = can.way === 'stories' ? IN_STORYBOOK : (can.why ?? 'There can be no sheet of it here.');
    return ofSelected(target, why, wish, key, doors);
  }
  const plan = await doors.plan(target.id);
  if (!plan) return { said: `${target.name} is no longer in the project’s code, or couldn’t be read.` };
  if (plan.why) return ofSelected(target, plan.why, wish, key, doors);
  const frames = doors.frames();
  const full = whyNoRoom(frames.length, wish.count + (sheetScreen(frames, plan.path) ? 0 : 1));
  return full ? { said: full } : ofSheet(target, plan, wish, key, doors);
}
