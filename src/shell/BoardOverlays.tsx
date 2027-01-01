import { useSyncExternalStore } from 'react';
import type { View } from '../model/viewport.ts';
import { withCodexNote } from '../shared/codexNote.ts';
import { AgentStatusLine } from './AgentPresence.tsx';
import { AppDownNotice } from './AppDownNotice.tsx';
import { AskBar } from './AskBar.tsx';
import { askIconBox, pointerOnSelection } from './askTarget.ts';
import { BoardConflictNotice } from './BoardConflictNotice.tsx';
import { CommentPins } from './CommentPins.tsx';
import { DrawnChooser } from './DrawnChooser.tsx';
import type {
  BoardDomain,
  ClaudeDomain,
  CommentsDomain,
  ConfigDomain,
  EditsDomain,
  SelectionDomain,
  ViewDomain,
} from './domains.ts';
import { ElementBar } from './ElementBar.tsx';
import { barTarget } from './elementBar.ts';
import type { ElementEdits } from './elementFields.ts';
import { MovedNotice } from './MovedNotice.tsx';
import { noticesKey } from './noticesKey.ts';
import { OptionNotice } from './OptionNotice.tsx';
import { PageKeyNotice } from './PageKeyNotice.tsx';
import { floating, PartBoundary } from './PartBoundary.tsx';
import type { Ready } from './ready.ts';
import { runRows } from './runsView.ts';
import { screenBox, selectionBox, selectionKey } from './selection.ts';
import { selectionRects, withRect } from './selectionRect.ts';
import { snapshotStore } from './snapshotStore.ts';
import { TroubleNotice } from './TroubleNotice.tsx';
import { useView } from './useCamera.ts';
import type { ComponentOptionsApi } from './useComponentOptions.ts';
import type { ComponentSheetApi } from './useComponentSheet.ts';
import { useDismissable } from './useDismissed.ts';
import { useShownBoard, useShownSizes } from './useItemDragView.ts';
import { useLatest } from './useLatest.ts';

interface PinsProps {
  /** The board, whose screens the pins are on. */
  drawn: Ready['board'];
  board: Pick<BoardDomain, 'sizes'>;
  comments: Pick<
    CommentsDomain,
    | 'threads'
    | 'names'
    | 'pinRects'
    | 'pinnable'
    | 'floating'
    | 'openThread'
    | 'draft'
    | 'openFloating'
    | 'closeFloating'
    | 'reply'
    | 'resolve'
    | 'remove'
    | 'postComment'
    | 'cancelDraft'
  >;
  showing: boolean;
  showingDocs: boolean;
  camera: View;
}

function Pins({ board, comments, showing, showingDocs, camera, ...props }: PinsProps) {
  // Pins follow the screen they're on while it's dragged.
  const { frames, docs } = useShownBoard(props.drawn);
  const sizes = useShownSizes(board.sizes);
  return (
    <CommentPins
      threads={showing ? comments.threads : []}
      names={comments.names}
      frames={frames}
      docs={(showingDocs && docs) || []}
      sizes={sizes}
      connected={comments.pinnable}
      rects={comments.pinRects}
      view={camera}
      selectedId={comments.floating?.id ?? comments.openThread}
      floating={comments.floating}
      draft={comments.draft?.at ?? null}
      onOpen={comments.openFloating}
      onCloseFloating={comments.closeFloating}
      onReply={comments.reply}
      onResolve={comments.resolve}
      onDelete={comments.remove}
      onPost={comments.postComment}
      onCancel={comments.cancelDraft}
    />
  );
}

interface AskProps {
  board: Ready['board'];
  sizes: BoardDomain['sizes'];
  view: Pick<ViewDomain, 'viewport' | 'tool' | 'uiHidden' | 'elementBar' | 'panels'>;
  edits: ElementEdits & Pick<EditsDomain, 'tokens'>;
  selection: Pick<SelectionDomain, 'selected' | 'pointerOver'>;
  claude: Pick<ClaudeDomain, 'target' | 'askFocus' | 'ask' | 'runs'>;
  camera: View;
}

/**
 * For a bar that has gone with something typed in it: whether its screen is still on the board and something is still
 * picked. An element that left its page is picked no more, and there the panel's field drops what was typed too.
 */
function useStillThere(selected: AskProps['selection']['selected'], board: AskProps['board']) {
  const latest = useLatest({ selected, board });
  return (frameId: string) => !!latest.current.selected && latest.current.board.frames.some((f) => f.id === frameId);
}

function Ask({ sizes: savedSizes, view, selection, claude, camera, edits, ...props }: AskProps) {
  // The box round what's selected follows it while it's dragged.
  const board = useShownBoard(props.board);
  const sizes = useShownSizes(savedSizes);
  // The picked element as its page has scrolled it: only this draws again for that.
  const live = useSyncExternalStore(selectionRects.subscribe, selectionRects.get);
  const selected = withRect(selection.selected, live);
  const box = selectionBox(selected, board, sizes);
  const stage = view.viewport.current;
  const target = barTarget(selected, { on: view.elementBar, tool: view.tool, hidden: view.uiHidden });
  // With the app down the screen's snapshot lies over the page: an edit there would change what nobody sees.
  const covered = useSyncExternalStore(snapshotStore.subscribe, () => !!target && snapshotStore.covers(target.frameId));
  const at = covered ? null : target;
  const screen = at && screenBox(at.frameId, board, sizes);
  const stays = useStillThere(selection.selected, props.board);
  return (
    <AskBar
      // The bar at a picked element stands where the icon would, and asks for it.
      bar={
        at && box && screen && stage
          ? (ask) => (
              // Of its own: the box for asking, with what's typed there, stays when the bar fails.
              // Remounted for another element: nothing half typed for one goes to the next.
              <PartBoundary key={`${at.frameId}:${at.el.id}`} name="The bar at the element" wrap={floating}>
                <ElementBar
                  sel={at}
                  box={box}
                  screen={screen}
                  scrolls={live?.scrolls ?? 0}
                  view={camera}
                  stage={stage}
                  edits={edits}
                  panels={view.panels}
                  ask={ask}
                  stays={() => stays(at.frameId)}
                />
              </PartBoundary>
            )
          : undefined
      }
      target={view.tool === 'inspect' && !view.uiHidden ? claude.target : null}
      box={box}
      iconBox={askIconBox(selected, box)}
      pointerOn={pointerOnSelection(selected, selection.pointerOver)}
      view={camera}
      stage={stage}
      unavailable={claude.runs.unavailable}
      focusSignal={claude.askFocus}
      choosesRun={claude.runs.agent === 'claude'}
      onAsk={claude.ask}
    />
  );
}

interface BoardOverlaysProps {
  sheet: Pick<ComponentSheetApi, 'notice' | 'dismiss'>;
  options: Pick<ComponentOptionsApi, 'notice' | 'dismiss'>;
  ready: Ready;
  config: Pick<ConfigDomain, 'target' | 'notice' | 'notices' | 'codexNote'>;
  view: AskProps['view'] & Pick<ViewDomain, 'store' | 'layers'>;
  board: PinsProps['board'] &
    Pick<
      BoardDomain,
      | 'saveConflict'
      | 'saveTrouble'
      | 'mergedNotice'
      | 'keptNotice'
      | 'editsNotice'
      | 'trouble'
      | 'openDoc'
      | 'newScreen'
    >;
  selection: AskProps['selection'];
  edits: AskProps['edits'];
  comments: PinsProps['comments'];
  claude: AskProps['claude'] & Pick<ClaudeDomain, 'status' | 'sayings' | 'moved' | 'picked'>;
}

/** What's drawn over the board in screen px: Claude's status, comment pins and the box for asking Claude. */
export function BoardOverlays({
  ready,
  config,
  view,
  board,
  selection,
  edits,
  comments,
  claude,
  sheet,
  options,
}: BoardOverlaysProps) {
  const camera = useView(view.store);
  const told = useDismissable(withCodexNote(config.notices, config.codexNote, claude.runs.agent));
  const said = noticesKey([
    config.target,
    config.notice,
    ...told.map((n) => n.text),
    !!board.saveConflict,
    board.saveTrouble,
    board.mergedNotice?.text,
    board.keptNotice?.text,
    board.editsNotice?.text,
    board.trouble.text,
    sheet.notice,
    options.notice,
    // Said again as a look ends: what it found is new then.
    ...[...claude.moved.notices, ...claude.picked.notices].map((n) => `${n.key} ${JSON.stringify(n.found)}`),
  ]);
  return (
    <>
      <PartBoundary name="The status line" resetKey={claude.status} wrap={floating}>
        <AgentStatusLine status={claude.status} runs={runRows(claude.runs.turns, claude.sayings)} />
      </PartBoundary>
      {/* Before the notices and the pins, so that they and an open comment card are drawn over the bar at an element. */}
      <PartBoundary name="The box for asking" resetKey={selectionKey(selection.selected)} wrap={floating}>
        <Ask
          board={ready.board}
          sizes={board.sizes}
          view={view}
          selection={selection}
          edits={edits}
          claude={claude}
          camera={camera}
        />
      </PartBoundary>
      <PartBoundary name="The notices" resetKey={said} wrap={floating}>
        <div className="notice-stack">
          <AppDownNotice target={config.target} />
          <PageKeyNotice />
          {board.saveConflict && <BoardConflictNotice {...board.saveConflict} />}
          {board.saveTrouble && <TroubleNotice text={board.saveTrouble} />}
          {board.mergedNotice && <TroubleNotice text={board.mergedNotice.text} dismiss={board.mergedNotice.dismiss} />}
          {board.keptNotice && (
            <TroubleNotice
              text={board.keptNotice.text}
              dismiss={board.keptNotice.dismiss}
              action={board.keptNotice.merge ? { label: 'Merge both sides', run: board.keptNotice.merge } : undefined}
            />
          )}
          {board.editsNotice && <TroubleNotice text={board.editsNotice.text} dismiss={board.editsNotice.dismiss} />}
          {/* With a document open, its own notice is in the dialog, where Tab reaches it (`DocReader`). */}
          {board.trouble.text && !board.openDoc && (
            <TroubleNotice text={board.trouble.text} dismiss={board.trouble.dismiss} />
          )}
          {claude.moved.notices.map((n) => (
            <MovedNotice key={n.key} notice={n} goTo={claude.moved.goTo} dismiss={claude.moved.dismiss} />
          ))}
          {claude.picked.notices.map((n) => (
            <OptionNotice key={n.key} notice={n} goTo={claude.picked.goTo} dismiss={claude.picked.dismiss} />
          ))}
          {sheet.notice && <TroubleNotice text={sheet.notice} dismiss={sheet.dismiss} />}
          {options.notice && <TroubleNotice text={options.notice} dismiss={options.dismiss} />}
          {told.map((n) => (
            <TroubleNotice key={n.text} text={n.text} dismiss={n.dismiss} />
          ))}
          {config.notice && (
            <div className="app-down" role="status">
              <span>{config.notice}</span>
            </div>
          )}
        </div>
      </PartBoundary>
      <PartBoundary name="Comment pins" resetKey={comments.threads} wrap={floating}>
        <Pins
          drawn={ready.board}
          board={board}
          comments={comments}
          showing={view.layers.comments}
          showingDocs={view.layers.docs}
          camera={camera}
        />
      </PartBoundary>
      <DrawnChooser
        frames={ready.board.frames}
        view={camera}
        stage={view.viewport.current}
        newScreen={board.newScreen}
      />
    </>
  );
}
