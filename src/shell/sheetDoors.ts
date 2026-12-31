// What putting a component sheet on the board is given of the shell.

import type { FrameModel } from '../model/board.ts';
import { DEFAULT_DEVICE } from '../model/viewport.ts';
import { askTarget } from './askTarget.ts';
import type { AddingActions } from './boardAdding.ts';
import { askSheet, askSheetWay } from './componentsAsk.ts';
import type { ExploreDoors } from './exploreRun.ts';
import type { FrameOrigins } from './frameOrigins.ts';
import type { CheckDoors } from './movedRun.ts';
import type { OptionDoors } from './optionRun.ts';
import type { Selection } from './selection.ts';
import { sheetReads } from './sheetReads.ts';
import { type SheetDoors, sheetScreen } from './sheetRun.ts';
import type { AskClaudeApi } from './useAskClaude.ts';
import type { OwnerAnswer } from './useOwner.ts';
import { askStoriesOrNot } from './useStories.ts';

interface Parts {
  frames: FrameModel[];
  actions: Pick<AddingActions, 'addScreens' | 'addStories' | 'reveal'>;
  claude: Pick<AskClaudeApi, 'ask' | 'runs'>;
}

export const sheetDoors = ({ frames, actions, claude }: Parts): SheetDoors => ({
  way: () => askSheetWay(),
  plan: (component) => askSheet(component),
  stories: askStoriesOrNot,
  frames: () => frames,
  addStories: actions.addStories,
  addScreen: (path, name) => actions.addScreens([{ path, device: DEFAULT_DEVICE.name, name }]),
  reveal: (frame) => actions.reveal(frame),
  ask: claude.ask,
  noClaude: () => claude.runs.unavailable,
});

/** What comparing a component's sheet with its option is given besides what looking at a page takes. */
export const optionDoors = (
  check: CheckDoors,
  frames: () => FrameModel[],
  origins: FrameOrigins | null,
): OptionDoors => ({
  ...check,
  screen: (idOrPath) => frames().find((f) => f.id === idOrPath) ?? sheetScreen(frames(), idOrPath) ?? null,
  own: () => (origins ? [origins.app, origins.draft] : []),
  names: async ({ component }) => (await askSheet(component))?.names ?? null,
});

/** How long a sheet's page has to draw itself before options are asked for all the same, and how often it is looked at, in ms. */
const DRAWN_WITHIN = 8000;
const LOOK_EVERY = 200;

/** What asking for options of a component is given besides: what's selected, and when its sheet has drawn itself. */
export function exploreDoors(
  sheet: SheetDoors,
  { frames, selection, owner }: { frames: () => FrameModel[]; selection: Selection | null; owner: OwnerAnswer | null },
): ExploreDoors {
  const target = selection?.kind === 'element' ? askTarget(selection, { frames: frames() }) : null;
  return {
    ...sheet,
    // As they are when asked: a sheet that was just made has only now come on the board.
    frames,
    selected: () => target && { target, owner: owner?.owner ?? null },
    drawn: async (path) => {
      const isDrawn = () => {
        const screen = sheetScreen(frames(), path);
        const read = screen && sheetReads.of(screen.id);
        return !!read?.cells && !read.waiting;
      };
      const until = Date.now() + DRAWN_WITHIN;
      while (!isDrawn() && Date.now() < until) await new Promise((next) => setTimeout(next, LOOK_EVERY));
    },
  };
}
