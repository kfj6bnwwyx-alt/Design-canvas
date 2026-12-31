// What's on the board, in the order it sits, with its filter and keys: the right panel's Board tab (PanelViews.tsx) and
// the published viewer's floating outline (OutlinePanel.tsx). The list is one tab stop: the arrows move through it,
// Enter picks and Escape closes.

import { type KeyboardEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { filterUnplaced, omittedNotice, type UnplacedDoc } from '../model/unplacedDocs.ts';
import { DocIcon, DraftIcon, FrameIcon, HeadingIcon, NoteIcon } from './icons.tsx';
import { filterOutline, KIND_NAMES, type OutlineEntry, type OutlineKind } from './outline.ts';
import { clampedTo, focusAfterPlacing, isTypedCharacter, outlineKeyStep } from './outlineKeys.ts';
import { UnplacedDocs } from './UnplacedDocs.tsx';
import './Outline.css';

const ICONS: Record<OutlineKind, () => ReactNode> = {
  screen: FrameIcon,
  draft: DraftIcon,
  doc: DocIcon,
  note: NoteIcon,
  heading: HeadingIcon,
};

export interface OutlineBodyProps {
  entries: OutlineEntry[];
  /** The entry that is selected or last picked, which the list marks. */
  selectedId: string | null;
  onPick: (entry: OutlineEntry) => void;
  /** Escape and, in the viewer, the close button. */
  onClose: () => void;
  /** Documents with no card, offered to place: the canvas has them, the published viewer doesn't. */
  unplaced?: UnplacedDoc[];
  onPlace?: (slug: string) => void;
  /** How many documents the project holds that the canvas doesn't list: the list says so. */
  omittedDocs?: number;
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

/** The list's state and keys: its filter, and the list the arrows move through. */
export function useBoardList({ entries, onPick, onClose, unplaced, onPlace }: OutlineBodyProps) {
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

type BoardListProps = Pick<OutlineBodyProps, 'entries' | 'selectedId' | 'onPlace' | 'omittedDocs'> & {
  board: ReturnType<typeof useBoardList>;
};

/** What's on the board, with its filter. */
export function BoardList({ board, entries, selectedId, onPlace, omittedDocs = 0 }: BoardListProps) {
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
        aria-label="Filter the board"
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
