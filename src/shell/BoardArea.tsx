import type { ProjectContext } from '../shared/context.ts';
import { projectLabel } from '../shared/project.ts';
import { AgentMarker, AgentStatusLine } from './AgentPresence.tsx';
import { AppDownNotice } from './AppDownNotice.tsx';
import { AskBar } from './AskBar.tsx';
import { askIconBox, pointerOnSelection } from './askTarget.ts';
import { CommentPins } from './CommentPins.tsx';
import { SafeMode } from './SafeMode.tsx';
import { Stage } from './Stage.tsx';
import { selectionBox } from './selection.ts';
import { Toolbar } from './Toolbar.tsx';
import { useView } from './useCamera.ts';
import type { Ready, Shell } from './useShell.ts';

interface Props {
  shell: Shell;
  ready: Ready;
}

/** Why there's no theme menu when the app only follows the system setting. */
function themeNote(context: ProjectContext | null): string {
  return context?.theme?.kind === 'media'
    ? "The app's theme follows the system setting (prefers-color-scheme), which a page in a frame can't be given, so there's no theme menu."
    : '';
}

function BoardTitle({ shell }: { shell: Shell }) {
  const { target, project, context } = shell.config;
  return (
    <div className="board-title" title={[target ?? '', ...project.notes, themeNote(context)].join('\n').trim()}>
      {target && target !== 'unknown' ? new URL(target).host : 'Canvas'}
      {projectLabel(project) && <span className="board-stack"> · {projectLabel(project)}</span>}
    </div>
  );
}

/** What's drawn over the board in screen px: Claude's status, comment pins and the box for asking Claude. */
function BoardOverlays({ shell, ready }: Props) {
  const { commentFlow, comments, ui, camera, boards, selection, claude } = shell;
  const { board } = ready;
  const box = selectionBox(selection.selection, board, boards.sizes);
  const view = useView(camera.store);
  return (
    <>
      <AgentStatusLine status={shell.agentStatus} />
      <AppDownNotice target={shell.config.target} />
      <CommentPins
        threads={shell.layers.comments ? comments.threads : []}
        names={shell.mentionNames}
        frames={board.frames}
        sizes={boards.sizes}
        connected={shell.status.connected}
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
        target={ui.tool === 'inspect' && !ui.uiHidden ? shell.asking : null}
        box={box}
        iconBox={askIconBox(selection.selection, box)}
        pointerOn={pointerOnSelection(selection.selection, ui.pointerOver)}
        view={view}
        stage={shell.viewport.current}
        unavailable={claude.runs.unavailable}
        focusSignal={ui.askFocus}
        onAsk={claude.ask}
      />
    </>
  );
}

function BoardStage({ shell, ready }: Props) {
  const { boards, camera, ui, selection, actions, inspectors, commentFlow } = shell;
  const view = useView(camera.store);
  return (
    <Stage
      viewport={shell.viewport}
      board={ready.drawn}
      sizes={boards.sizes}
      working={shell.working.marks}
      view={view}
      setView={camera.setView}
      tool={ui.tool}
      spaceHeld={ui.spaceHeld}
      activeFrameId={ready.active.id}
      selected={selection.canvasSel}
      editingNote={ui.editingNote}
      connected={shell.status.connected}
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
      onPick={(id) => shell.pickOption(id).catch(shell.claude.report)}
      marker={<AgentMarker status={shell.agentStatus} board={ready.board} sizes={boards.sizes} />}
      onEditNote={ui.setEditingNote}
      onNoteChange={boards.updateNote}
      onConnect={actions.addConnector}
      onReconnect={boards.updateConnector}
      onEditLabel={() => {
        ui.setPanelView('design');
        ui.focusLabel();
      }}
    >
      <BoardOverlays shell={shell} ready={ready} />
    </Stage>
  );
}

/** The canvas fills the whole column; the controls float over it. */
export function BoardArea({ shell, ready }: Props) {
  const { ui, config, history, show } = shell;
  const zoom = useView(shell.camera.store).z;
  return (
    <div className="stage-wrap">
      <BoardStage shell={shell} ready={ready} />
      <BoardTitle shell={shell} />
      {config.safe && <SafeMode allow={config.safe.allow} notices={shell.blocked} review={config.review} />}
      <Toolbar
        ref={shell.toolbar}
        tool={ui.tool}
        zoom={zoom}
        canTidy={ready.board.frames.length > 1}
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        canZoomToSelection={!!shell.selection.selection}
        hidden={ui.uiHidden}
        theme={shell.theme}
        themeChoice={ui.themeChoice}
        onTheme={ui.setThemeChoice}
        onTool={(t) => {
          if (t === 'comment') show('comments');
          if (t === 'connect') show('connectors');
          ui.setTool(t);
        }}
        layers={shell.layers}
        onToggleLayer={shell.toggleLayer}
        run={shell.run}
      />
    </div>
  );
}
