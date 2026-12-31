// What the right panel shows under its tabs: the board's list and the element tree here, and whatever else it is given.
// One wrapper holds the tabs and all of it, so switching moves no tab, and its keys are the list's while one shows.

import { type KeyboardEvent, type ReactNode, useEffect, useId } from 'react';
import { componentsKeys } from './componentsKeys.ts';
import type { OutlineDomain } from './domains.ts';
import { LayersTree, useLayersKeys } from './LayersTree.tsx';
import { BoardList, useBoardList } from './OutlineBody.tsx';
import { PartBoundary } from './PartBoundary.tsx';
import { turnAndFocus } from './panelFocus.ts';
import { listShows, type RightView } from './panels.ts';
import { RightTabs, tabId } from './RightTabs.tsx';
import type { ComponentsApi } from './useComponents.ts';
import type { PanelsApi } from './usePanels.ts';
import './LayersTree.css';

interface Props {
  panels: PanelsApi;
  outline: OutlineDomain;
  components: ComponentsApi;
  /** How many threads are still open, on the Comments tab. */
  openThreads: number;
  /** What's selected: a view that failed is drawn again for something else. */
  resetKey?: unknown;
  /** What Controls or Comments shows. */
  children: ReactNode;
}

/** The two lists' state and keys, and the keys of the Components view. */
function useLists(panels: PanelsApi, outline: OutlineDomain, components: ComponentsApi) {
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
    components: componentsKeys(components, close),
  };
  // Where a bare click must not leave the focus on the page, where ⌫ is the board's.
  const held = listed || panels.view === 'components';
  return { board, layers, held, onKeyDown: onKeyDown[panels.view] };
}

/** The board's count, or how much of it the filter leaves: the sighted person's, as the status line is read out. */
function BoardCount({ shown, all, filtered }: { shown: number; all: number; filtered: boolean }) {
  return (
    <p className="panel-count" aria-hidden="true">
      {filtered ? `${shown} of ${all}` : all} on the board
    </p>
  );
}

const NAMES: Record<RightView, string> = {
  board: 'The board list',
  layers: 'Layers',
  controls: 'Controls',
  components: 'Components',
  comments: 'Comments',
};

/** The board's list, where that's the view. */
function BoardView({ board, outline }: { board: ReturnType<typeof useBoardList>; outline: OutlineDomain }) {
  return (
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
  );
}

export function PanelViews({ panels, outline, components, openThreads, resetKey, children }: Props) {
  const { board, layers, held, onKeyDown } = useLists(panels, outline, components);
  const id = useId();
  const { view } = panels;
  return (
    <section
      className="panel-views"
      aria-label="Panel contents"
      // A click on a bare part of a list focuses this, so ⌫ isn't the board's there.
      tabIndex={held ? -1 : undefined}
      // A press on the board lets go of what has the focus in a list, or the letters typed next go to its filter.
      data-let-go={held ? '' : undefined}
      onKeyDown={onKeyDown}
    >
      <RightTabs
        view={view}
        openThreads={openThreads}
        onTab={panels.showRight}
        onHide={() => turnAndFocus(panels.closeRight, '.panel-open.is-right')}
        panel={id}
        components={components.on}
      />
      <div className="tab-panel" id={id} role="tabpanel" aria-labelledby={tabId(id, view)}>
        {/* One for each view: what another view did is nothing to this one. */}
        <PartBoundary key={view} name={NAMES[view]} resetKey={resetKey}>
          {view === 'board' && <BoardView board={board} outline={outline} />}
          {view === 'layers' && (
            <div className="outline-body">
              <LayersTree tree={outline.tree} field={layers.field} list={layers.list} />
            </div>
          )}
          {children}
        </PartBoundary>
      </div>
    </section>
  );
}
