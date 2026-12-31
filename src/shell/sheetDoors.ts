// What putting a component sheet on the board is given of the shell.

import type { FrameModel } from './board.ts';
import type { AddingActions } from './boardAdding.ts';
import { askSheet, askSheetWay } from './componentsAsk.ts';
import type { SheetDoors } from './sheetRun.ts';
import type { AskClaudeApi } from './useAskClaude.ts';
import { askStories } from './useStories.ts';
import { DEFAULT_DEVICE } from './viewport.ts';

interface Parts {
  frames: FrameModel[];
  actions: Pick<AddingActions, 'addScreens' | 'addStories' | 'reveal'>;
  claude: Pick<AskClaudeApi, 'ask' | 'runs'>;
}

export const sheetDoors = ({ frames, actions, claude }: Parts): SheetDoors => ({
  way: () => askSheetWay(),
  plan: (component) => askSheet(component),
  stories: () => askStories().catch(() => []),
  frames: () => frames,
  addStories: actions.addStories,
  addScreen: (path, name) => actions.addScreens([{ path, device: DEFAULT_DEVICE.name, name }]),
  reveal: (frame) => actions.reveal(frame),
  ask: claude.ask,
  noClaude: () => claude.runs.unavailable,
});
