import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { whyNotHere } from '../model/drawnLanding.ts';
import { docPinSpot } from '../shared/docPins.ts';
import { AgentMarkers } from './AgentPresence.tsx';
import { cardHeights } from './cardHeights.ts';
import type { BoardDomain, ClaudeDomain, CommentsDomain, SelectionDomain, ViewDomain } from './domains.ts';
import { PartBoundary, unseen } from './PartBoundary.tsx';
import type { Ready } from './ready.ts';
import { Stage } from './Stage.tsx';
import { tabStopScreen } from './screenTabStop.ts';
import { useView } from './useCamera.ts';

export interface BoardStageProps {
  ready: Ready;
  view: Pick<ViewDomain, 'viewport' | 'store' | 'setView' | 'tool' | 'spaceHeld' | 'panels' | 'openMenu'>;
  board: Pick<
    BoardDomain,
    | 'sizes'
    | 'layered'
    | 'working'
    | 'connected'
    | 'editingNote'
    | 'setEditingNote'
    | 'focusLabel'
    | 'register'
    | 'welcome'
    | 'moveItem'
    | 'renameFrame'
    | 'setFrameHeight'
    | 'fitFrame'
    | 'reloadFrame'
    | 'snapshotBack'
    | 'pageLeaving'
    | 'updateNote'
    | 'updateHeading'
    | 'updateDoc'
    | 'docs'
    | 'setOpenDoc'
    | 'addConnector'
    | 'updateConnector'
    | 'pointing'
  >;
  selection: Pick<SelectionDomain, 'canvasSel' | 'selected' | 'clearSelection' | 'selectItem'>;
  comments: Pick<CommentsDomain, 'closeFloating' | 'pinRects' | 'placeComment' | 'threads'>;
  claude: Pick<ClaudeDomain, 'status' | 'sayings' | 'pickOption' | 'report' | 'runs'>;
  /** A screen is being stepped through: the board behind takes no click and no focus. */
  inert: boolean;
  /** Drawn over the board in screen px. */
  children?: ReactNode;
}

/** The infinite canvas, following the camera. Only this and what's drawn over it redraw on a pan. */
export function BoardStage({ ready, view, board, selection, comments, claude, inert, children }: BoardStageProps) {
  const camera = useView(view.store);
  return (
    <Stage
      inert={inert}
      viewport={view.viewport}
      board={ready.drawn}
      sizes={board.sizes}
      layered={board.layered}
      working={board.working}
      runWorking={claude.runs.working}
      view={camera}
      setView={view.setView}
      tool={view.tool}
      spaceHeld={view.spaceHeld}
      activeFrameId={ready.active.id}
      selected={selection.canvasSel}
      tabStop={tabStopScreen(selection.selected)}
      editingNote={board.editingNote}
      connected={board.connected}
      rects={comments.pinRects}
      pointing={board.pointing}
      origins={ready.origins}
      register={board.register}
      onFrameLoad={board.welcome}
      onBackgroundClick={(at) => {
        comments.closeFloating();
        if (view.tool !== 'comment') return selection.clearSelection();
        comments.placeComment({ kind: 'canvas', x: Math.round(at.x), y: Math.round(at.y) }, at);
      }}
      onSelect={selection.selectItem}
      // As a pick in a page does (panels.ts). With the Comment tool a pick in a page is a comment, so nothing turns.
      onClickItem={() => view.tool !== 'comment' && view.panels.pickedInPage()}
      onMove={board.moveItem}
      onContextMenu={(item, at) => view.openMenu({ item, ...at })}
      onRenameFrame={board.renameFrame}
      onFrameHeight={board.setFrameHeight}
      onFitFrame={board.fitFrame}
      onReloadFrame={board.reloadFrame}
      onSnapshotBack={board.snapshotBack}
      onFramePageGone={board.pageLeaving}
      onPick={(id) => claude.pickOption(id).catch(claude.report)}
      marker={
        <PartBoundary name="Claude’s markers" resetKey={claude.status} wrap={unseen}>
          <AgentMarkers
            status={claude.status}
            sayings={claude.sayings}
            turns={claude.runs.turns}
            board={ready.board}
            sizes={board.sizes}
            rects={comments.pinRects}
          />
        </PartBoundary>
      }
      onEditNote={board.setEditingNote}
      onNoteChange={board.updateNote}
      onHeadingChange={board.updateHeading}
      docs={board.docs}
      onOpenDoc={(id) => board.setOpenDoc({ id, edit: false })}
      onDocChange={board.updateDoc}
      onCommentDoc={(doc) => {
        comments.closeFloating();
        const slug = doc.slug;
        const on = comments.threads.filter((t) => t.anchor.kind === 'doc' && t.anchor.slug === slug);
        comments.placeComment({ kind: 'doc', slug }, docPinSpot(doc, on.filter((t) => !t.resolved).length));
      }}
      // The whole board: what's hidden from view is still there to be covered.
      whyNotDrawn={(box) => whyNotHere(ready.board, board.sizes, cardHeights.all(), box)}
      onConnect={board.addConnector}
      onReconnect={board.updateConnector}
      onEditLabel={() => {
        // Drawn first, so the field is there to hear it (useBoardViewShell's copyName is the same).
        flushSync(() => view.panels.showRight('controls'));
        board.focusLabel();
      }}
    >
      {children}
    </Stage>
  );
}
