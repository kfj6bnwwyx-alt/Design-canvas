import { type KeyboardEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Grabber } from './Grabber.tsx';
import { CloseIcon, DocIcon, DraftIcon, FrameIcon, HeadingIcon, NoteIcon } from './icons.tsx';
import { LayersTree, type OutlineTab, OutlineTabs, tabId, useLayersKeys } from './LayersTree.tsx';
import { filterOutline, KIND_NAMES, type OutlineEntry, type OutlineKind } from './outline.ts';
import { clampedTo, focusAfterPlacing, isTypedCharacter, outlineKeyStep } from './outlineKeys.ts';
import { UnplacedDocs } from './UnplacedDocs.tsx';
import { filterUnplaced, omittedNotice, type UnplacedDoc } from './unplacedDocs.ts';
import type { ElementTreeApi } from './useElementTree.ts';
import './Outline.css';

const ICONS: Record<OutlineKind, () => ReactNode> = {
  screen: FrameIcon,
  draft: DraftIcon,
  doc: DocIcon,
  note: NoteIcon,
  heading: HeadingIcon,
};

interface Props {
  entries: OutlineEntry[];
  /** The entry that is selected or last picked, which the list marks. */
  selectedId: string | null;
  onPick: (entry: OutlineEntry) => void;
  /** Escape and the close button. Whoever opened it puts focus back on what did. */
  onClose: () => void;
  /** Documents with no card, offered to place: the canvas has them, the published viewer doesn't. */
  unplaced?: UnplacedDoc[];
  onPlace?: (slug: string) => void;
  /** How many documents the project holds that the canvas doesn't list: the outline says so. */
  omittedDocs?: number;
  /** The canvas's outline can be dragged wider; the published viewer's keeps its size. */
  resizable?: boolean;
  /** The canvas's tabs, and what the Layers one shows; the published viewer has neither. */
  layers?: { tab: OutlineTab; onTab: (tab: OutlineTab) => void; tree: ElementTreeApi };
}

const nameOf = (e: OutlineEntry) => [KIND_NAMES[e.kind], e.label, e.detail].filter(Boolean).join(', ');

/** One row of the list: the listbox has the focus and the keys, so a row only answers a click. */
function OutlineRow({
  entry: e,
  id,
  selected,
  cursor,
  onPick,
}: {
  entry: OutlineEntry;
  id: string;
  selected: boolean;
  cursor: boolean;
  onPick: () => void;
}) {
  const Icon = ICONS[e.kind];
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the keys are handled on the listbox, which has the focus
    // biome-ignore lint/a11y/useFocusableInteractive: an option isn't focused; the listbox points at it with aria-activedescendant
    <div
      id={id}
      role="option"
      aria-selected={selected}
      aria-label={nameOf(e)}
      className={`outline-row is-${e.kind}${cursor ? ' is-cursor' : ''}`}
      onClick={onPick}
    >
      <span className="outline-icon">
        <Icon />
      </span>
      <span className="outline-text">
        <span className="outline-label">{e.label}</span>
        {e.detail && <span className="outline-detail">{e.detail}</span>}
      </span>
    </div>
  );
}

/** The board tab's state and keys: its filter, and the list the arrows move through. */
function useBoardList({ entries, onPick, onClose, unplaced, onPlace }: Props) {
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const prefix = useId();
  const shown = useMemo(() => filterOutline(entries, query), [entries, query]);
  const offered = useMemo(() => filterUnplaced(unplaced ?? [], query), [unplaced, query]);
  const cursor = clampedTo(at, shown.length);
  const rowId = (i: number) => `${prefix}-${i}`;

  // The cursor stays in sight as the arrows take it down a long list.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the cursor moving
  useEffect(() => {
    document.getElementById(rowId(cursor))?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  // The button pressed goes with its document, so the focus goes to the list it joined rather than to the page.
  const place = (slug: string) => {
    onPlace?.(slug);
    focusAfterPlacing({ list: () => list.current, field: field.current, focused: () => document.activeElement });
  };
  const pickAt = (i: number) => {
    const entry = shown[i];
    if (entry) onPick(entry);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = outlineKeyStep(e.key, {
      typed: isTypedCharacter(e),
      inField: e.target === field.current,
      onRow: e.target !== e.currentTarget && !(e.target as HTMLElement).closest('button'),
      onPanel: e.target === e.currentTarget,
      cursor,
      count: shown.length,
    });
    if (step.kind === 'none') return;
    // Nothing here is for the board's own shortcuts: Escape must not also clear its selection.
    if (step.kind === 'to-filter') {
      e.stopPropagation();
      return field.current?.focus();
    }
    e.preventDefault();
    e.stopPropagation();
    if (step.kind === 'keep') return;
    if (step.kind === 'close') return onClose();
    if (step.kind === 'pick') return pickAt(cursor);
    setAt(step.to);
    if (step.intoList) list.current?.focus();
  };
  const search = (text: string) => {
    setQuery(text);
    setAt(0);
  };
  return { query, search, setAt, field, list, prefix, shown, offered, cursor, rowId, place, pickAt, onKeyDown };
}

type BoardListProps = Pick<Props, 'entries' | 'selectedId' | 'onPlace' | 'omittedDocs'> & {
  board: ReturnType<typeof useBoardList>;
};

/** What's on the board, with its filter. */
function BoardList({ board, entries, selectedId, onPlace, omittedDocs = 0 }: BoardListProps) {
  const { query, search, setAt, field, list, prefix, shown, offered, cursor, rowId, place, pickAt } = board;
  return (
    <>
      <input
        ref={field}
        className="outline-filter"
        type="search"
        value={query}
        onChange={(e) => search(e.target.value)}
        placeholder="Filter"
        aria-label="Filter the outline"
        aria-controls={`${prefix}-list`}
        autoComplete="off"
        spellCheck={false}
      />
      <p className="outline-status" role="status">
        {shown.length ? `${shown.length} ${shown.length === 1 ? 'item' : 'items'}` : 'Nothing matches'}
      </p>
      {omittedDocs > 0 && <p className="outline-notice">{omittedNotice(omittedDocs)}</p>}
      {shown.length > 0 ? (
        <div
          ref={list}
          id={`${prefix}-list`}
          className="outline-list"
          role="listbox"
          aria-label="On the board"
          tabIndex={0}
          aria-activedescendant={rowId(cursor)}
        >
          {shown.map((e, i) => (
            <OutlineRow
              key={`${e.kind}:${e.id}`}
              entry={e}
              id={rowId(i)}
              selected={e.id === selectedId}
              cursor={i === cursor}
              onPick={() => {
                setAt(i);
                pickAt(i);
              }}
            />
          ))}
        </div>
      ) : (
        <p className="outline-empty">{entries.length ? 'Nothing matches' : 'Nothing on the board yet'}</p>
      )}
      {onPlace && <UnplacedDocs docs={offered} onPlace={place} />}
    </>
  );
}

/**
 * What's on the board, in the order it sits, with a filter, and in the canvas a second tab with a screen's elements.
 * It floats over the board's left edge so the board is neither moved nor resized. Each list is one tab stop: the
 * arrows move through it, Enter picks, and Escape closes.
 */
export function OutlinePanel(props: Props) {
  const { entries, onClose, resizable, layers } = props;
  const board = useBoardList(props);
  const keys = useLayersKeys(layers?.tree, onClose);
  const self = useRef<HTMLElement>(null);
  const panelId = useId();
  const onLayers = layers?.tab === 'layers';

  // Opened to type in: the filter has the focus, or with no screen to filter, the tab.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only as it opens
  useEffect(() => {
    const field = board.field.current ?? keys.field.current;
    (field ?? self.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]'))?.focus();
  }, []);

  return (
    <section
      ref={self}
      className="outline"
      id="outline"
      aria-label="Outline"
      // A click on a bare part focuses the panel, so ⌫ isn't the board's there. The viewer's board deletes nothing.
      tabIndex={layers ? -1 : undefined}
      onKeyDown={onLayers ? keys.onKeyDown : board.onKeyDown}
    >
      {resizable && <Grabber kind="outline" label="Resize the outline" />}
      <header className="outline-head">
        {layers ? <OutlineTabs tab={layers.tab} onTab={layers.onTab} panel={panelId} /> : <h2>Outline</h2>}
        {!onLayers && (
          <span className="outline-count" aria-hidden="true">
            {board.query.trim() ? `${board.shown.length} of ${entries.length}` : entries.length}
          </span>
        )}
        <button type="button" className="icon" onClick={onClose} aria-label="Close the outline" title="Close  Esc">
          <CloseIcon />
        </button>
      </header>
      {layers && onLayers && <LayersTree tree={layers.tree} id={panelId} field={keys.field} list={keys.list} />}
      {!onLayers &&
        (layers ? (
          <div className="outline-body" id={panelId} role="tabpanel" aria-labelledby={tabId(panelId, 'board')}>
            <BoardList {...props} board={board} />
          </div>
        ) : (
          <BoardList {...props} board={board} />
        ))}
    </section>
  );
}
