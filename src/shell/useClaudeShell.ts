import { type RefObject, useMemo, useRef } from 'react';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { isVerified } from './editSending.ts';
import { checkDoors, goToMoved, hearsCode } from './movedDoors.ts';
import { cellRef } from './optionRun.ts';
import { componentInView } from './panels.ts';
import type { ElementSelection } from './selection.ts';
import { exploreDoors, optionDoors, sheetDoors } from './sheetDoors.ts';
import type { ActivityViewApi } from './useActivityView.ts';
import { useAskClaude } from './useAskClaude.ts';
import type { BoardApi } from './useBoard.ts';
import type { BoardActionsApi } from './useBoardActions.ts';
import type { ShellConfig } from './useCanvasConfig.ts';
import { useComponentOptions } from './useComponentOptions.ts';
import { type ReachEdits, useComponentReach } from './useComponentReach.ts';
import { useComponentSheet } from './useComponentSheet.ts';
import { useComponents } from './useComponents.ts';
import type { DraftTextApi } from './useDraftText.ts';
import type { EditingApi } from './useEditing.ts';
import { useInstances } from './useInstances.ts';
import { useLatest } from './useLatest.ts';
import { useMakeComponent } from './useMakeComponent.ts';
import { useMovedCheck } from './useMovedCheck.ts';
import { useOptionCheck } from './useOptionCheck.ts';
import { useOptions } from './useOptions.ts';
import type { OutlineApi } from './useOutline.ts';
import type { OwnerAnswer } from './useOwner.ts';
import { usePanels } from './usePanels.ts';
import type { SelectionApi } from './useSelection.ts';
import type { SimilarApi } from './useSimilar.ts';

interface ClaudeOptions {
  config: Pick<ShellConfig, 'projectKey' | 'componentsOn'>;
  frames: FrameModel[];
  selection: SelectionApi['selection'];
  inspectors: Inspectors;
  actions: Pick<BoardActionsApi, 'addScreens' | 'addStories' | 'reveal' | 'reloadPage'>;
  /** Where the selected element is written. */
  owner: OwnerAnswer | null;
  uiHidden: boolean;
  setActivityOpen: ActivityViewApi['setOpen'];
}

/** Asking Claude and its runs, the side panels it opens, and the Components view, whose sheets and options it draws. */
export function useClaudeShell(options: ClaudeOptions) {
  const { config, frames, selection, inspectors, actions, owner, uiHidden, setActivityOpen } = options;
  // Claude opens its panel, and whether it can run decides whether that panel starts open: each needs the other.
  const summonClaude = useRef(() => {});
  const claude = useAskClaude(() => summonClaude.current(), actions.reloadPage, config.projectKey ?? null);
  const panels = usePanels(claude.runs.heard ? !claude.runs.unavailable : null, uiHidden);
  // What brings the panel up is in the conversation, so Activity comes off it.
  summonClaude.current = () => {
    setActivityOpen(false);
    panels.summonClaude();
  };
  const components = useComponents(config.componentsOn, panels.view === 'components', () =>
    panels.showRight('components'),
  );
  const boardFrames = useLatest(frames);
  const boardDoors = sheetDoors({ frames, actions, claude });
  const sheet = useComponentSheet({
    on: config.componentsOn,
    showing: componentInView(true, panels, uiHidden) === true,
    open: components.openId,
    turns: claude.runs.turns,
    heard: claude.runs.heard,
    doors: boardDoors,
  });
  const componentOptions = useComponentOptions({
    turns: claude.runs.turns,
    sheet,
    doors: exploreDoors(boardDoors, { frames: () => boardFrames.current, selection, owner }),
  });
  const inView = componentInView(components.open, panels, uiHidden);
  const instances = useInstances(inspectors, frames, inView);
  return {
    claude,
    panels,
    boardFrames,
    boardDoors,
    instances,
    components: { ...components, instances, sheet, options: componentOptions },
  };
}

type ClaudeShell = ReturnType<typeof useClaudeShell>;

interface OnComponentsOptions {
  config: Pick<ShellConfig, 'projectKey' | 'componentsOn' | 'deployed' | 'codeHeard' | 'origins'>;
  /** What `useClaudeShell` gave. */
  asking: Pick<ClaudeShell, 'claude' | 'panels' | 'boardDoors'> & { boardFrames: RefObject<FrameModel[]> };
  frames: FrameModel[];
  elementSel: ElementSelection | null;
  selectItem: SelectionApi['selectItem'];
  inspectors: Inspectors;
  boards: Pick<BoardApi, 'removeFrames' | 'updateFrame'>;
  outline: Pick<OutlineApi, 'entries' | 'pick'>;
  draftText: Pick<DraftTextApi, 'read' | 'replace'>;
  checkpoint: () => void;
  edits: EditingApi['edits'];
  sent: EditingApi['sentEdits']['sent'];
  pages: ReachEdits['pages'];
  sending: Pick<EditingApi['sending'], 'discardVariant' | 'sendVersion'>;
  similar: SimilarApi;
  owner: OwnerAnswer | null;
  say: (text: string) => void;
}

/**
 * What Claude makes and changes of a component, and picking between its options: how far a change reaches, looking at
 * whether anything moved, and whether a component came to look like the option picked for it. Apart from
 * `useClaudeShell` because it needs undo and the edits, which need Claude first.
 */
export function useClaudeOnComponents(options: OnComponentsOptions) {
  const { config, asking, frames, elementSel, inspectors, boards, outline, draftText, checkpoint, say } = options;
  const { edits, sent, sending, similar, owner } = options;
  const { claude, panels, boardFrames, boardDoors } = asking;
  const reach = useComponentReach({
    owner,
    selected: elementSel,
    inspectors,
    frames,
    edits: { ...edits, list: edits.edits, pages: options.pages, isVerified: (t) => isVerified(t, sent) },
    checkpoint,
  });
  const hears = hearsCode(config);
  const doors = useMemo(
    () =>
      checkDoors(
        inspectors,
        () => boardFrames.current,
        () => hears,
      ),
    [inspectors, boardFrames, hears],
  );
  const moved = useMovedCheck({
    turns: claude.runs.turns,
    heard: claude.runs.heard,
    project: config.projectKey ?? null,
    doors,
    goTo: (row) => goToMoved(row, outline, inspectors),
  });
  const picked = useOptionCheck({
    turns: claude.runs.turns,
    heard: claude.runs.heard,
    project: config.projectKey ?? null,
    doors: optionDoors(doors, () => boardFrames.current, config.origins),
    ask: claude.ask,
    plan: boardDoors.plan,
  });
  const goTo = (frameId: string, cell: string) =>
    goToMoved({ frameId, now: cellRef(cell).selector }, outline, inspectors);
  const make = useMakeComponent({
    moved,
    selected: elementSel,
    owner,
    similar,
    frames,
    inspectors,
    ask: claude.ask,
    say,
    showControls: () => panels.showRight('controls'),
    unavailable: claude.runs.unavailable,
    componentsOn: config.componentsOn,
  });
  const pickOption = useOptions({
    frames,
    working: claude.runs.working,
    checkpoint,
    removeFrames: boards.removeFrames,
    updateFrame: boards.updateFrame,
    discardVariant: sending.discardVariant,
    sendVersion: sending.sendVersion,
    readDraft: draftText.read,
    replaceDraft: draftText.replace,
    select: (id) => options.selectItem({ kind: 'frame', id }),
    ask: claude.ask,
    changeComponent: picked.change,
  });
  return { reach, make, moved, pickOption, picked: { ...picked, goTo } };
}
