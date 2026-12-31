// Putting a component sheet on the board (SPEC.md "The component sheet"): as stories, or as a page Claude writes where it
// isn't there yet. Everything it does goes through `SheetDoors`, so it can be tested without the board.

import type { FrameModel } from '../model/board.ts';
import type { StoryScreen } from '../model/storySheet.ts';
import { type AskRequest, isOpenTurn, type Turn } from '../shared/claude.ts';
import {
  ALL_PAGE,
  isWhole,
  NEEDS_STORYBOOK,
  type SheetCan,
  type SheetPlan,
  sheetAsked,
  sheetAt,
} from '../shared/componentSheet.ts';
import { samePage } from '../shared/paths.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import type { Story } from '../shared/stories.ts';
import { storyGroups, storyScreens } from './storyPicking.ts';

/** The component a sheet is of; null for one example of each. */
export type SheetTarget = { id: string; name: string; file: string } | null;

export interface SheetDoors {
  /** Each null where the server couldn't say. */
  way: () => Promise<SheetCan | null>;
  plan: (component: string | null) => Promise<SheetPlan | null>;
  stories: () => Promise<Story[] | null>;
  frames: () => FrameModel[];
  addStories: (screens: StoryScreen[]) => void;
  addScreen: (path: string, name: string) => void;
  reveal: (frame: FrameModel) => void;
  /** Whether it was asked: if not, Claude's panel says why. */
  ask: (request: AskRequest) => Promise<boolean>;
  /** Why Claude can't be asked, or null. */
  noClaude: () => string | null;
}

/** What came of it: something to say, or the title of the sheet Claude was asked for. Neither where it's done. */
export interface SheetStart {
  said?: string;
  asked?: string;
  /** What it writes is in a new folder that isn't in .gitignore. */
  newFolder?: boolean;
}

/** The size *Component states…* starts at. */
const STORY_SIZE = 'Mobile';
/** How long the server may take to say that it has a request it was just given, in ms. */
const UNTOLD_FOR = 5000;

export const NO_ROOM = 'The board has no room for another screen.';

const fromRoot = (file: string) => file.replace(/^\.\//, '');

/** A component's own stories, or the first of each component's for a sheet of them all. */
export function storiesOf(stories: Story[], target: SheetTarget): Story[] {
  if (!target) return storyGroups(stories).map((group) => group.stories[0]);
  const own = stories.filter((s) => s.component !== undefined && fromRoot(s.component) === target.file);
  if (own.length) return own;
  // By name only where the story names no file, and only one component goes by it.
  const named = stories.filter((s) => !s.component && s.title.split('/').pop()?.trim() === target.name);
  return new Set(named.map((s) => s.title)).size === 1 ? named : [];
}

/** The ordinary screen that shows a sheet: the one at `path`, or with null the sheet of them all, wherever it's served. */
export const sheetScreen = (frames: FrameModel[], path: string | null): FrameModel | undefined =>
  frames.find((f) => {
    if (f.variant) return false;
    if (path !== null) return samePage(f.path, path);
    return sheetAt(new URL(f.path, 'http://canvas.invalid').pathname) === ALL_PAGE;
  });

function placeStories(stories: Story[] | null, target: SheetTarget, doors: SheetDoors): SheetStart {
  if (!stories) return { said: 'The canvas couldn’t read Storybook’s stories.' };
  const wanted = storiesOf(stories, target);
  if (!wanted.length)
    return { said: target ? `Storybook has no story of ${target.name}.` : 'Storybook has no stories.' };
  const { screens, left } = storyScreens(doors.frames(), wanted, [STORY_SIZE]);
  if (screens.length) doors.addStories(screens);
  if (left) return { said: `The board had room for ${screens.length} more. ${left} weren’t added.` };
  return screens.length ? {} : { said: 'They’re all on the board already.' };
}

/** The sheet's screen in view: the one there is, or a new one. */
function showScreen({ path, title }: SheetPlan, doors: SheetDoors): SheetStart {
  const there = sheetScreen(doors.frames(), path);
  if (there) doors.reveal(there);
  else if (doors.frames().length >= MAX_SCREENS) return { said: NO_ROOM };
  else doors.addScreen(path, title);
  return {};
}

async function askFor(plan: SheetPlan, target: SheetTarget, key: string, doors: SheetDoors): Promise<SheetStart> {
  const why = doors.noClaude();
  if (why) return { said: `Claude writes the sheet’s page, and can’t be asked: ${why}` };
  const sheet = sheetAsked({ key, component: target?.id ?? null });
  const isAsked = await doors.ask({ prompt: `Make the ${plan.title}`, mode: 'change', sheet });
  return isAsked ? { asked: plan.title, ...(plan.newFolder && { newFolder: true }) } : {};
}

/** Show a sheet, asking Claude for its page first where that isn't there. `isWanted` is asked after every wait. */
export async function startSheet(
  target: SheetTarget,
  key: string,
  doors: SheetDoors,
  isWanted: () => boolean,
): Promise<SheetStart> {
  const can = await doors.way();
  if (!isWanted()) return {};
  if (!can) return { said: 'The canvas couldn’t read the project.' };
  if (can.way === 'none') return { said: can.why ?? NEEDS_STORYBOOK };
  if (can.way === 'stories') {
    const stories = await doors.stories();
    return isWanted() ? placeStories(stories, target, doors) : {};
  }
  const plan = await doors.plan(target?.id ?? null);
  if (!isWanted()) return {};
  if (!plan) return { said: `${target?.name ?? 'It'} is no longer in the project’s code, or couldn’t be read.` };
  if (plan.why) return { said: plan.why };
  if (!plan.cells) return { said: 'The project has no components to show.' };
  return isWhole(plan) ? showScreen(plan, doors) : askFor(plan, target, key, doors);
}

/** Whether a run asked for `age` ms ago is over: one that isn't there may only not have been told of yet. */
export const isRunOver = (turn: Pick<Turn, 'status'> | undefined, age: number): boolean =>
  turn ? !isOpenTurn(turn) : age >= UNTOLD_FOR;

/** What to do now that Claude's run for a sheet is over: show what it wrote, and say what it didn't, or null. */
export async function finishSheet(
  component: string | null,
  title: string,
  ended: Turn['status'] | undefined,
  doors: SheetDoors,
): Promise<string | null> {
  const plan = await doors.plan(component);
  if (!plan) return `The canvas couldn’t look at the ${title}: the project’s source couldn’t be read.`;
  if (plan.why) return plan.why;
  if (!plan.paged || plan.missing === plan.cells) {
    if (ended === 'stopped') return `Claude was stopped before it wrote any of the ${title}.`;
    return `Claude wrote none of the ${title}. What it said is in its panel.`;
  }
  const { said } = showScreen(plan, doors);
  if (said) return said;
  if (plan.broken) return plan.broken;
  return plan.missing ? `The ${title}’s page has ${plan.cells - plan.missing} of its ${plan.cells} examples.` : null;
}
