import type { AgentStatus } from '../shared/agentStatus.ts';
import type { AskTarget } from '../shared/claude.ts';
import type { ProjectContext, ThemeSwitch } from '../shared/context.ts';
import type { Action } from '../shared/input.ts';
import { projectLabel } from '../shared/project.ts';
import { AgentMarker, AgentStatusLine } from './AgentPresence.tsx';
import { AppDownNotice } from './AppDownNotice.tsx';
import { AskBar } from './AskBar.tsx';
import { askIconBox, pointerOnSelection } from './askTarget.ts';
import type { BlockedNotice } from './blocked.ts';
import type { Inspectors } from './bridge.ts';
import { CommentPins } from './CommentPins.tsx';
import type { Layers } from './layers.ts';
import type { Ready } from './ready.ts';
import { SafeMode } from './SafeMode.tsx';
import { Stage } from './Stage.tsx';
import { selectionBox } from './selection.ts';
import { Toolbar } from './Toolbar.tsx';
import type { AskClaudeApi } from './useAskClaude.ts';
import type { BoardApi } from './useBoard.ts';
import type { BoardActionsApi } from './useBoardActions.ts';
import type { BoardCameraApi } from './useBoardCamera.ts';
import { type CameraApi, useView } from './useCamera.ts';
import type { ShellConfig } from './useCanvasConfig.ts';
import type { ClaudeRunsApi } from './useClaude.ts';
import type { CommentFlowApi } from './useCommentFlow.ts';
import type { CommentsApi } from './useComments.ts';
import type { SelectionApi } from './useSelection.ts';
import type { UiApi } from './useUiState.ts';
import type { UndoApi } from './useUndo.ts';
import type { WorkingApi } from './useWorking.ts';

export interface BoardAreaProps {
  ready: Ready;
  config: Pick<ShellConfig, 'target' | 'project' | 'context' | 'safe' | 'review' | 'notice'>;
  blocked: BlockedNotice[];
  viewport: BoardCameraApi['viewport'];
  toolbar: BoardCameraApi['toolbar'];
  camera: Pick<CameraApi, 'store' | 'setView'>;
  ui: Pick<
    UiApi,
    | 'tool'
    | 'setTool'
    | 'spaceHeld'
    | 'uiHidden'
    | 'themeChoice'
    | 'setThemeChoice'
    | 'editingNote'
    | 'setEditingNote'
    | 'setPanelView'
    | 'focusLabel'
    | 'pointerOver'
    | 'askFocus'
  >;
  boards: Pick<BoardApi, 'sizes' | 'moveItem' | 'setFrameHeight' | 'updateNote' | 'updateConnector'>;
  selection: Pick<SelectionApi, 'selection' | 'canvasSel' | 'clearSelection' | 'selectItem'>;
  actions: Pick<BoardActionsApi, 'renameFrame' | 'fitFrame' | 'addConnector'>;
  inspectors: Pick<Inspectors, 'register' | 'welcome'>;
  comments: Pick<CommentsApi, 'threads' | 'reply' | 'resolve' | 'remove'>;
  commentFlow: Pick<
    CommentFlowApi,
    | 'pinRects'
    | 'floating'
    | 'openThread'
    | 'draft'
    | 'openFloating'
    | 'closeFloating'
    | 'postComment'
    | 'cancelDraft'
    | 'placeComment'
  >;
  connected: Record<string, boolean>;
  claude: Pick<AskClaudeApi, 'ask' | 'report'> & { runs: Pick<ClaudeRunsApi, 'unavailable'> };
  agentStatus: AgentStatus | null;
  working: WorkingApi['marks'];
  layers: Layers;
  show: (layer: keyof Layers) => void;
  toggleLayer: (layer: keyof Layers) => void;
  history: Pick<UndoApi, 'canUndo' | 'canRedo'>;
  theme: Exclude<ThemeSwitch, { kind: 'media' }> | null;
  run: (action: Action) => void;
  pickOption: (id: string) => Promise<void>;
  mentionNames: string[];
  asking: AskTarget | null;
}

/** Why there's no theme menu when the app only follows the system setting. */
function themeNote(context: ProjectContext | null): string {
  return context?.theme?.kind === 'media'
    ? "The app's theme follows the system setting (prefers-color-scheme), which a page in a frame can't be given, so there's no theme menu."
    : '';
}

function BoardTitle({ config }: Pick<BoardAreaProps, 'config'>) {
  const { target, project, context } = config;
  return (
    <div className="board-title" title={[target ?? '', ...project.notes, themeNote(context)].join('\n').trim()}>
      {target && target !== 'unknown' ? new URL(target).host : 'Canvas'}
      {projectLabel(project) && <span className="board-stack"> · {projectLabel(project)}</span>}
    </div>
  );
}

/** What's drawn over the board in screen px: Claude's status, comment pins and the box for asking Claude. */
function BoardOverlays(props: BoardAreaProps) {
  const { commentFlow, comments, ui, camera, boards, selection, ready } = props;
  const { board } = ready;
  const box = selectionBox(selection.selection, board, boards.sizes);
  const view = useView(camera.store);
  return (
    <>
      <AgentStatusLine status={props.agentStatus} />
      <AppDownNotice target={props.config.target} />
      {props.config.notice && (
        <div className="app-down" role="status">
          <span>{props.config.notice}</span>
        </div>
      )}
      <CommentPins
        threads={props.layers.comments ? comments.threads : []}
        names={props.mentionNames}
        frames={board.frames}
        sizes={boards.sizes}
        connected={props.connected}
        rects={commentFlow.pinRects}
        view={view}
        selectedId={commentFlow.floating?.id ?? commentFlow.openThread}
        floating={commentFlow.floating}
        draft={commentFlow.draft?.at ?? null}
        onOpen={commentFlow.openFloating}
        onCloseFloating={commentFlow.closeFloating}
        onReply={comments.reply}
        onResolve={comments.resolve}
        onDelete={comments.remove}
        onPost={commentFlow.postComment}
        onCancel={commentFlow.cancelDraft}
      />
      <AskBar
        target={ui.tool === 'inspect' && !ui.uiHidden ? props.asking : null}
        box={box}
        iconBox={askIconBox(selection.selection, box)}
        pointerOn={pointerOnSelection(selection.selection, ui.pointerOver)}
        view={view}
        stage={props.viewport.current}
        unavailable={props.claude.runs.unavailable}
        focusSignal={ui.askFocus}
        onAsk={props.claude.ask}
      />
    </>
  );
}

function BoardStage(props: BoardAreaProps) {
  const { boards, camera, ui, selection, actions, inspectors, commentFlow, ready } = props;
  const view = useView(camera.store);
  return (
    <Stage
      viewport={props.viewport}
      board={ready.drawn}
      sizes={boards.sizes}
      working={props.working}
      view={view}
      setView={camera.setView}
      tool={ui.tool}
      spaceHeld={ui.spaceHeld}
      activeFrameId={ready.active.id}
      selected={selection.canvasSel}
      editingNote={ui.editingNote}
      connected={props.connected}
      origins={ready.origins}
      register={inspectors.register}
      onFrameLoad={inspectors.welcome}
      onBackgroundClick={(at) => {
        commentFlow.closeFloating();
        if (ui.tool !== 'comment') return selection.clearSelection();
        commentFlow.placeComment({ kind: 'canvas', x: Math.round(at.x), y: Math.round(at.y) }, at);
      }}
      onSelect={selection.selectItem}
      onMove={boards.moveItem}
      onRenameFrame={actions.renameFrame}
      onFrameHeight={boards.setFrameHeight}
      onFitFrame={actions.fitFrame}
      onPick={(id) => props.pickOption(id).catch(props.claude.report)}
      marker={<AgentMarker status={props.agentStatus} board={ready.board} sizes={boards.sizes} />}
      onEditNote={ui.setEditingNote}
      onNoteChange={boards.updateNote}
      onConnect={actions.addConnector}
      onReconnect={boards.updateConnector}
      onEditLabel={() => {
        ui.setPanelView('design');
        ui.focusLabel();
      }}
    >
      <BoardOverlays {...props} />
    </Stage>
  );
}

function BoardToolbar(props: BoardAreaProps) {
  const { ui, history, show } = props;
  const zoom = useView(props.camera.store).z;
  return (
    <Toolbar
      ref={props.toolbar}
      tool={ui.tool}
      zoom={zoom}
      canTidy={props.ready.board.frames.length > 1}
      canUndo={history.canUndo}
      canRedo={history.canRedo}
      canZoomToSelection={!!props.selection.selection}
      hidden={ui.uiHidden}
      theme={props.theme}
      themeChoice={ui.themeChoice}
      onTheme={ui.setThemeChoice}
      onTool={(t) => {
        if (t === 'comment') show('comments');
        if (t === 'connect') show('connectors');
        ui.setTool(t);
      }}
      layers={props.layers}
      onToggleLayer={props.toggleLayer}
      run={props.run}
    />
  );
}

/** The canvas fills the whole column; the controls float over it. */
export function BoardArea(props: BoardAreaProps) {
  const { config } = props;
  return (
    <div className="stage-wrap">
      <BoardStage {...props} />
      <BoardTitle config={config} />
      {config.safe && <SafeMode allow={config.safe.allow} notices={props.blocked} review={config.review} />}
      <BoardToolbar {...props} />
    </div>
  );
}
