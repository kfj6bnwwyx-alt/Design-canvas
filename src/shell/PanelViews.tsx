// What the right panel shows under its tabs: the board's list and the element tree here, and whatever else it is given.
// One wrapper holds the tabs and all of it, so switching moves no tab, and its keys are the list's while one shows.

import { type KeyboardEvent, type ReactNode, useEffect, useId } from 'react';
import type { OutlineDomain } from './domains.ts';
import { LayersTree, useLayersKeys } from './LayersTree.tsx';
import { BoardList, useBoardList } from './OutlineBody.tsx';
import { turnAndFocus } from './panelFocus.ts';
import { listShows, type RightView } from './panels.ts';
import { RightTabs, tabId } from './RightTabs.tsx';
import type { PanelsApi } from './usePanels.ts';
import './LayersTree.css';

interface Props {
  panels: PanelsApi;
  outline: OutlineDomain;
  /** What Controls or Comments shows. */
  children: ReactNode;
}

/** The two lists' state and keys. */
function useLists(panels: PanelsApi, outline: OutlineDomain) {
  // Esc in a list goes back to the controls, with the focus on their tab rather than on the page, where ⌫ is the board's.
  const close = () => turnAndFocus(() => panels.showRight('controls'), '.panel-tabs [aria-selected="true"]');
  const board = useBoardList({
    entries: outline.entries,
    selectedId: outline.selectedId,
    onPick: outline.pick,
    onClose: close,
    unplaced: outline.unplaced,
    onPlace: outline.place,
  });
  const layers = useLayersKeys(outline.tree, close);
  const listed = listShows(panels.view);
  // The next look at the lists starts with everything listed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only as the lists are left
  useEffect(() => {
    if (!listed) board.search('');
  }, [listed]);
  const onKeyDown: Partial<Record<RightView, (e: KeyboardEvent) => void>> = {
    board: board.onKeyDown,
    layers: layers.onKeyDown,
  };
  return { board, layers, listed, onKeyDown: onKeyDown[panels.view] };
}

/** The board's count, or how much of it the filter leaves: the sighted person's, as the status line is read out. */
function BoardCount({ shown, all, filtered }: { shown: number; all: number; filtered: boolean }) {
  return (
    <p className="panel-count" aria-hidden="true">
      {filtered ? `${shown} of ${all}` : all} on the board
    </p>
  );
}

export function PanelViews({ panels, outline, children }: Props) {
  const { board, layers, listed, onKeyDown } = useLists(panels, outline);
  const id = useId();
  const { view } = panels;
  return (
    <section
      className="panel-views"
      aria-label="Panel contents"
      // A click on a bare part of a list focuses this, so ⌫ isn't the board's there.
      tabIndex={listed ? -1 : undefined}
      // A press on the board lets go of what has the focus in a list, or the letters typed next go to its filter.
      data-let-go={listed ? '' : undefined}
      onKeyDown={onKeyDown}
    >
      <RightTabs
        view={view}
        onTab={panels.showRight}
        onHide={() => turnAndFocus(panels.closeRight, '.panel-open.is-right')}
        panel={id}
      />
      {/* With comments showing no tab is selected, so there's no tab's panel to name. */}
      <div
        className="tab-panel"
        id={id}
        {...(view !== 'comments' && { role: 'tabpanel', 'aria-labelledby': tabId(id, view) })}
      >
        {view === 'board' && (
          <div className="outline-body">
            <BoardCount shown={board.shown.length} all={outline.entries.length} filtered={!!board.query.trim()} />
            <BoardList
              board={board}
              entries={outline.entries}
              selectedId={outline.selectedId}
              onPlace={outline.place}
              omittedDocs={outline.omitted}
            />
          </div>
        )}
        {view === 'layers' && (
          <div className="outline-body">
            <LayersTree tree={outline.tree} field={layers.field} list={layers.list} />
          </div>
        )}
        {children}
      </div>
    </section>
  );
}
