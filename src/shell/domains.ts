// What the shell's two areas are given, grouped by what it's about rather than by which hook it comes from. Each is a
// plain object of what the board and the panel use, so nothing under them has to know the hooks. The fields are listed
// one by one so a domain holds no more than its type says.

import type { TrackedEdit } from '../model/edits.ts';
import type { TakenBackNote } from '../model/takenBack.ts';
import type { ActivityEvent } from '../shared/activity.ts';
import type { AgentSaying, AgentStatus } from '../shared/agentStatus.ts';
import type { AskTarget } from '../shared/claude.ts';
import type { ThemeSwitch } from '../shared/context.ts';
import type { Action } from '../shared/input.ts';
import type { NamedThing } from '../shared/names.ts';
import type { ClickedElement } from '../shared/protocol.ts';
import type { BlockedNotice } from './blocked.ts';
import type { Inspectors } from './bridge.ts';
import type { RenameDoc } from './docRenaming.ts';
import type { Layers } from './layers.ts';
import { menuPicks } from './menuPicks.ts';
import type { PinRectStore } from './pins.ts';
import type { Pointing } from './pointing.ts';
import { restingScreens } from './restingScreens.ts';
import { selectEdit, selectIn } from './selectEdit.ts';
import { after, tokensInSteps } from './undoSteps.ts';
import type { ActivityViewApi } from './useActivityView.ts';
import type { AskClaudeApi } from './useAskClaude.ts';
import type { BoardApi } from './useBoard.ts';
import type { BoardActionsApi } from './useBoardActions.ts';
import type { BoardCameraApi } from './useBoardCamera.ts';
import type { ShellConfig } from './useCanvasConfig.ts';
import type { CommentFlowApi } from './useCommentFlow.ts';
import type { CommentsApi } from './useComments.ts';
import type { ComponentOptionsApi } from './useComponentOptions.ts';
import type { ReachSwitchModel } from './useComponentReach.ts';
import type { ComponentSheetApi } from './useComponentSheet.ts';
import type { ComponentsApi } from './useComponents.ts';
import type { ContextMenuApi } from './useContextMenu.ts';
import type { DirectSwapsApi } from './useDirectSwaps.ts';
import type { DocPlacingApi } from './useDocPlacing.ts';
import type { DocsApi } from './useDocs.ts';
import type { EditingApi } from './useEditing.ts';
import type { InstancesApi } from './useInstances.ts';
import type { useLayersTab } from './useLayersTab.ts';
import type { MakeApi } from './useMakeComponent.ts';
import type { MovedCheckApi } from './useMovedCheck.ts';
import type { NewScreenApi } from './useNewScreen.ts';
import type { OptionCheckApi } from './useOptionCheck.ts';
import type { OutlineApi } from './useOutline.ts';
import type { OwnerAnswer } from './useOwner.ts';
import type { PanelsApi } from './usePanels.ts';
import type { SelectionApi } from './useSelection.ts';
import type { SimilarApi } from './useSimilar.ts';
import type { SimilarLetGoApi } from './useSimilarLetGo.ts';
import type { StepApi } from './useStepThrough.ts';
import type { TokensApi } from './useTokens.ts';
import type { Trouble } from './useTrouble.ts';
import type { UiApi } from './useUiState.ts';
import type { UndoApi } from './useUndo.ts';
import type { WorkingApi } from './useWorking.ts';

/** The project on the canvas, and what safe mode has refused. */
export interface ConfigDomain
  extends Pick<ShellConfig, 'target' | 'project' | 'context' | 'safe' | 'review' | 'notice' | 'notices' | 'codexNote'> {
  blocked: BlockedNotice[];
}

/** How the canvas is being looked at and worked with, apart from what's on it. */
export interface ViewDomain
  extends Pick<BoardCameraApi, 'viewport' | 'toolbar'>,
    Pick<BoardCameraApi['camera'], 'store' | 'setView'>,
    Pick<
      UiApi,
      | 'tool'
      | 'setTool'
      | 'spaceHeld'
      | 'uiHidden'
      | 'showUiThen'
      | 'allMotion'
      | 'toggleAllMotion'
      | 'keepLive'
      | 'toggleKeepLive'
      | 'elementBar'
      | 'toggleElementBar'
      | 'themeChoice'
      | 'setThemeChoice'
      | 'setHelp'
    >,
    Pick<UndoApi, 'canUndo' | 'canRedo'>,
    ContextMenuApi {
  /** Which side panels show (usePanels.ts). */
  panels: PanelsApi;
  theme: Exclude<ThemeSwitch, { kind: 'media' }> | null;
  layers: Layers;
  show: (layer: keyof Layers) => void;
  toggleLayer: (layer: keyof Layers) => void;
  run: (action: Action) => void;
}

/** The screens, notes, documents and lines on the board, and what can be done to them. */
export interface BoardDomain
  extends Pick<
      BoardApi,
      | 'sizes'
      | 'layered'
      | 'saveConflict'
      | 'saveTrouble'
      | 'mergedNotice'
      | 'keptNotice'
      | 'editsNotice'
      | 'moveItem'
      | 'setFrameHeight'
      | 'updateNote'
      | 'updateHeading'
      | 'updateDoc'
      | 'updateConnector'
      | 'updateFrame'
      | 'renameVariant'
      | 'heightSource'
      | 'fullHeight'
    >,
    Pick<
      BoardActionsApi,
      | 'renameFrame'
      | 'fitFrame'
      | 'reloadFrame'
      | 'addConnector'
      | 'resizeFrame'
      | 'navigate'
      | 'deleteSelected'
      | 'deleteItem'
      | 'duplicateAsVariant'
      | 'addScreens'
      | 'addStories'
      | 'duplicate'
      | 'duplicateDoc'
      | 'copy'
      | 'paste'
      | 'addSizes'
      | 'detachSizes'
    >,
    Pick<Inspectors, 'register' | 'welcome'>,
    Pick<UiApi, 'editingNote' | 'setEditingNote' | 'openDoc' | 'setOpenDoc' | 'labelFocus' | 'focusLabel'> {
  /** The project's documents, which cards on the board show. */
  docs: Pick<DocsApi, 'bySlug' | 'loaded' | 'save'>;
  /** Screens made from a size someone chose. */
  newScreen: NewScreenApi;
  /** Name a document's file after its new title, with its cards and undo following. */
  renameDoc: RenameDoc;
  /** Back to the page a link followed on a screen's last-seen snapshot left (snapshotTrail.ts). */
  snapshotBack: (frameId: string) => void;
  /** A screen's live page has gone, though the screen stays. */
  pageLeaving: (frameId: string) => void;
  /** What an action on the board couldn't do, said over it. */
  trouble: Trouble;
  /** The target app. */
  target: string | null;
  connected: Record<string, boolean>;
  /** Asking a screen what element a line's end is over. */
  pointing: Pointing;
  /** Where each screen sees the elements lines end on. */
  lineRects: PinRectStore;
  working: WorkingApi['marks'];
  names: NamedThing[];
  activity: ActivityEvent[];
  /** Whether Activity is open, what is new in it and what was cleared from view. */
  activityView: ActivityViewApi;
  /** The log's earlier events couldn't be loaded. */
  activityFailed: boolean;
}

/** What's selected, on the board or in a page. */
export interface SelectionDomain
  extends Pick<SelectionApi, 'canvasSel' | 'elementSel' | 'clearSelection' | 'selectItem'>,
    Pick<UiApi, 'pointerOver' | 'copySignal'> {
  selected: SelectionApi['selection'];
  /** Outlining and counting what is like the selected element, in every screen. */
  similar: SimilarApi;
  /** Where the selected element is written; null for no element, a draft's, or a canvas that doesn't say. */
  owner: OwnerAnswer | null;
  /** Show a component's page in the Components view. */
  openComponent: (id: string) => void;
  /** The selected element's switch between its component everywhere and this one; null where there's no certain one. */
  reach: ReachSwitchModel | null;
  /** Making a component of the selected element and those like it. */
  make: MakeApi;
  /** Why Show similar went off, when its element went. */
  similarLetGo: SimilarLetGoApi;
  /** Select an edit's element in its screen's page, waking the screen first when it rests. */
  selectInPage: (t: TrackedEdit) => void;
  /** Select the element a right-click was on, and do `then` once it is (menuPicks.ts). */
  selectClicked: (frameId: string, element: ClickedElement, then: () => void) => void;
}

type Edits = EditingApi['edits'];
type Sending = EditingApi['sending'];
type Sent = EditingApi['sentEdits'];

/** The edits made here, and sending them to Claude. */
export interface EditsDomain
  extends Pick<Edits, 'changedProps' | 'offScaleProps' | 'replacedProps' | 'overriddenProps' | 'change'>,
    Pick<
      Sending,
      | 'held'
      | 'resetElement'
      | 'resetAll'
      | 'isDetached'
      | 'variantName'
      | 'send'
      | 'resend'
      | 'versionsOf'
      | 'sendVersion'
    >,
    Pick<Sent, 'sent' | 'holds' | 'unreachable' | 'withdraw'>,
    Pick<
      EditingApi,
      | 'scale'
      | 'scope'
      | 'scopeDevice'
      | 'uncheckable'
      | 'reachNotes'
      | 'gone'
      | 'say'
      | 'generated'
      | 'reanchor'
      | 'fileValues'
      | 'pages'
      | 'changeRoute'
      | 'routeNotes'
    >,
    Pick<UiApi, 'setScoped'> {
  list: TrackedEdit[];
  /** Says what a field is about to change, for undo's steps (useUndo.ts). */
  changing: UndoApi['changing'];
  /** Sent edits that undo took back, or couldn't. */
  takenBack: TakenBackNote[];
  /** Having the canvas write an edit that is only class swaps. */
  direct: DirectSwapsApi;
  /** The design tokens of the page: listed, changed, reset. */
  tokens: TokensApi;
}

/** The threads, and what's going on with them on the board. */
export interface CommentsDomain
  extends Pick<CommentsApi, 'threads' | 'load' | 'reload' | 'reply' | 'resolve' | 'remove' | 'ask'>,
    Pick<
      CommentFlowApi,
      | 'pinRects'
      | 'pinnable'
      | 'pins'
      | 'floating'
      | 'openThread'
      | 'draft'
      | 'repinning'
      | 'commentError'
      | 'openFloating'
      | 'closeFloating'
      | 'openFromList'
      | 'postComment'
      | 'cancelDraft'
      | 'placeComment'
      | 'repin'
      | 'commentOnDoc'
      | 'docFilter'
      | 'showOnDoc'
      | 'docFilterShown'
    > {
  /** Your name. */
  me: string;
  /** Those you can mention. */
  names: string[];
}

/** Claude: what it's doing, and asking it for something. */
export interface ClaudeDomain
  extends Pick<AskClaudeApi, 'ask' | 'report' | 'runs'>,
    Pick<UiApi, 'askFocus' | 'focusAsk'> {
  /** The latest thing anyone said they're doing. */
  status: AgentStatus | null;
  /** What each run and session says it's doing. */
  sayings: AgentSaying[];
  /** What asking would be about. */
  target: AskTarget | null;
  pickOption: (id: string) => Promise<void>;
  /** Whether anything moved where Claude put a new component. */
  moved: Pick<MovedCheckApi, 'notices' | 'goTo' | 'dismiss'>;
  /** Whether a component came to look like the option picked for it. */
  picked: Pick<OptionCheckApi, 'notices' | 'dismiss'> & { goTo: (screen: string, cell: string) => void };
}

/** The list of what's on the board, which flies to an item and selects it, and the documents it can place. */
export type OutlineDomain = OutlineApi & DocPlacingApi & { tree: ReturnType<typeof useLayersTab>['tree'] };

export interface ShellDomains {
  config: ConfigDomain;
  view: ViewDomain;
  board: BoardDomain;
  outline: OutlineDomain;
  step: StepApi;
  selection: SelectionDomain;
  edits: EditsDomain;
  comments: CommentsDomain;
  claude: ClaudeDomain;
  components: ComponentsApi & { instances: InstancesApi; sheet: ComponentSheetApi; options: ComponentOptionsApi };
}

/** What the canvas learned of the project, with what it read from the live page added to the detection notes. */
export function configDomain(config: ShellConfig, blocked: BlockedNotice[], probeNotes: string[] = []): ConfigDomain {
  const { target, context, safe, review, notice, notices, codexNote } = config;
  const project = probeNotes.length
    ? { ...config.project, notes: [...config.project.notes, ...probeNotes] }
    : config.project;
  return { target, project, context, safe, review, notice, notices, codexNote, blocked };
}

interface ViewParts extends Pick<ViewDomain, 'panels' | 'theme' | 'layers' | 'show' | 'toggleLayer' | 'run'> {
  frame: BoardCameraApi;
  ui: UiApi;
  history: Pick<UndoApi, 'canUndo' | 'canRedo'>;
  menu: ContextMenuApi;
}

export function viewDomain({
  frame,
  ui,
  history,
  menu,
  panels,
  theme,
  layers,
  show,
  toggleLayer,
  run,
}: ViewParts): ViewDomain {
  return {
    menu: menu.menu,
    openMenu: menu.openMenu,
    takeUpMenu: menu.takeUpMenu,
    closeMenu: menu.closeMenu,
    viewport: frame.viewport,
    toolbar: frame.toolbar,
    store: frame.camera.store,
    setView: frame.camera.setView,
    tool: ui.tool,
    setTool: ui.setTool,
    spaceHeld: ui.spaceHeld,
    uiHidden: ui.uiHidden,
    showUiThen: ui.showUiThen,
    allMotion: ui.allMotion,
    toggleAllMotion: ui.toggleAllMotion,
    keepLive: ui.keepLive,
    toggleKeepLive: ui.toggleKeepLive,
    elementBar: ui.elementBar,
    toggleElementBar: ui.toggleElementBar,
    themeChoice: ui.themeChoice,
    setThemeChoice: ui.setThemeChoice,
    setHelp: ui.setHelp,
    panels,
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    theme,
    layers,
    show,
    toggleLayer,
    run,
  };
}

interface BoardParts
  extends Pick<
    BoardDomain,
    | 'target'
    | 'connected'
    | 'pointing'
    | 'lineRects'
    | 'working'
    | 'names'
    | 'activity'
    | 'activityView'
    | 'activityFailed'
    | 'renameDoc'
    | 'snapshotBack'
    | 'pageLeaving'
    | 'trouble'
    | 'newScreen'
  > {
  docs: DocsApi;
  boards: BoardApi;
  actions: BoardActionsApi;
  inspectors: Inspectors;
  ui: UiApi;
}

export function boardDomain({ boards, actions, inspectors, ui, docs, ...rest }: BoardParts): BoardDomain {
  return {
    ...rest,
    docs: { bySlug: docs.bySlug, loaded: docs.loaded, save: docs.save },
    sizes: boards.sizes,
    layered: boards.layered,
    saveConflict: boards.saveConflict,
    saveTrouble: boards.saveTrouble,
    mergedNotice: boards.mergedNotice,
    keptNotice: boards.keptNotice,
    editsNotice: boards.editsNotice,
    moveItem: boards.moveItem,
    setFrameHeight: boards.setFrameHeight,
    updateNote: boards.updateNote,
    updateHeading: boards.updateHeading,
    updateDoc: boards.updateDoc,
    updateConnector: boards.updateConnector,
    updateFrame: boards.updateFrame,
    renameVariant: boards.renameVariant,
    heightSource: boards.heightSource,
    fullHeight: boards.fullHeight,
    renameFrame: actions.renameFrame,
    fitFrame: actions.fitFrame,
    reloadFrame: actions.reloadFrame,
    addConnector: actions.addConnector,
    resizeFrame: actions.resizeFrame,
    navigate: actions.navigate,
    deleteSelected: actions.deleteSelected,
    deleteItem: actions.deleteItem,
    duplicateAsVariant: actions.duplicateAsVariant,
    addScreens: actions.addScreens,
    addStories: actions.addStories,
    duplicate: actions.duplicate,
    duplicateDoc: actions.duplicateDoc,
    copy: actions.copy,
    paste: actions.paste,
    addSizes: actions.addSizes,
    detachSizes: actions.detachSizes,
    register: inspectors.register,
    welcome: inspectors.welcome,
    editingNote: ui.editingNote,
    setEditingNote: ui.setEditingNote,
    openDoc: ui.openDoc,
    setOpenDoc: ui.setOpenDoc,
    labelFocus: ui.labelFocus,
    focusLabel: ui.focusLabel,
  };
}

export function selectionDomain(
  selection: SelectionApi,
  ui: UiApi,
  inspectors: Inspectors,
  similar: SimilarApi,
  similarLetGo: SimilarLetGoApi,
  owner: OwnerAnswer | null,
  openComponent: (id: string) => void,
  reach: ReachSwitchModel | null,
  make: MakeApi,
): SelectionDomain {
  const doors = {
    send: inspectors.send,
    showsSnapshot: (id: string) => restingScreens.showsSnapshot(id),
    whenLive: (id: string) => restingScreens.whenLive(id),
  };
  return {
    similar,
    similarLetGo,
    owner,
    make,
    openComponent,
    reach,
    selected: selection.selection,
    canvasSel: selection.canvasSel,
    elementSel: selection.elementSel,
    clearSelection: selection.clearSelection,
    selectItem: selection.selectItem,
    pointerOver: ui.pointerOver,
    copySignal: ui.copySignal,
    selectInPage: (t) => selectEdit(t, doors),
    selectClicked: (frameId, element, then) => {
      menuPicks.wait(frameId, element, then);
      selectIn(frameId, element.id, element, doors);
    },
  };
}

export function editsDomain(
  editing: EditingApi,
  ui: UiApi,
  direct: DirectSwapsApi,
  history: Pick<UndoApi, 'changing' | 'checkpoint'>,
): EditsDomain {
  const { edits, sending, sentEdits } = editing;
  return {
    direct,
    list: edits.edits,
    tokens: tokensInSteps(editing.tokens, history),
    fileValues: editing.fileValues,
    changedProps: edits.changedProps,
    offScaleProps: edits.offScaleProps,
    replacedProps: edits.replacedProps,
    overriddenProps: edits.overriddenProps,
    change: edits.change,
    changing: history.changing,
    held: sending.held,
    resetElement: after(history.checkpoint, sending.resetElement),
    resetAll: after(history.checkpoint, sending.resetAll),
    isDetached: sending.isDetached,
    reanchor: editing.reanchor,
    variantName: sending.variantName,
    send: sending.send,
    resend: sending.resend,
    versionsOf: sending.versionsOf,
    sendVersion: sending.sendVersion,
    sent: sentEdits.sent,
    holds: sentEdits.holds,
    unreachable: sentEdits.unreachable,
    withdraw: sentEdits.withdraw,
    scale: editing.scale,
    pages: editing.pages,
    changeRoute: editing.changeRoute,
    routeNotes: editing.routeNotes,
    uncheckable: editing.uncheckable,
    reachNotes: editing.reachNotes,
    gone: editing.gone,
    say: editing.say,
    generated: editing.generated,
    takenBack: editing.takenBack.notes,
    scope: editing.scope,
    scopeDevice: editing.scopeDevice,
    setScoped: ui.setScoped,
  };
}

export function commentsDomain(
  comments: CommentsApi,
  flow: CommentFlowApi,
  people: Pick<CommentsDomain, 'me' | 'names'>,
): CommentsDomain {
  return {
    ...people,
    threads: comments.threads,
    load: comments.load,
    reload: comments.reload,
    reply: comments.reply,
    resolve: comments.resolve,
    remove: comments.remove,
    ask: comments.ask,
    pinRects: flow.pinRects,
    pinnable: flow.pinnable,
    pins: flow.pins,
    floating: flow.floating,
    openThread: flow.openThread,
    draft: flow.draft,
    repinning: flow.repinning,
    commentError: flow.commentError,
    openFloating: flow.openFloating,
    closeFloating: flow.closeFloating,
    openFromList: flow.openFromList,
    postComment: flow.postComment,
    cancelDraft: flow.cancelDraft,
    placeComment: flow.placeComment,
    repin: flow.repin,
    commentOnDoc: flow.commentOnDoc,
    docFilter: flow.docFilter,
    showOnDoc: flow.showOnDoc,
    docFilterShown: flow.docFilterShown,
  };
}

export function claudeDomain(
  claude: AskClaudeApi,
  ui: UiApi,
  rest: Pick<ClaudeDomain, 'status' | 'sayings' | 'target' | 'pickOption' | 'moved' | 'picked'>,
): ClaudeDomain {
  return {
    ...rest,
    ask: claude.ask,
    report: claude.report,
    runs: claude.runs,
    askFocus: ui.askFocus,
    focusAsk: ui.focusAsk,
  };
}
