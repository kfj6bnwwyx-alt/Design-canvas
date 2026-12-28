// The outline's Layers tab: one screen's elements as a tree. What it holds is elementTree (useElementTree.ts); *Layers*
// is only what the person reads. What a page says of itself is only ever shown as text.

import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { MAX_TREE_LOOKED, type TreeKind, type TreeRow } from '../shared/elementTree.ts';
import { holdLetters, holdsLetters } from './heldLetters.ts';
import { BoxIcon, ChevronIcon, ControlIcon, DraftIcon, FrameIcon, ImageIcon, TextIcon } from './icons.tsx';
import { cursorIn, type LayersKeyStep, type LayersPlace, type Letters, layersKeyStep } from './layersKeys.ts';
import type { ElementTreeApi } from './useElementTree.ts';
import './LayersTree.css';

export type OutlineTab = 'board' | 'layers';

const TABS: { tab: OutlineTab; label: string }[] = [
  { tab: 'board', label: 'Board' },
  { tab: 'layers', label: 'Layers' },
];

/** A tab's id, which the panel it shows is named by. */
export const tabId = (panel: string, tab: OutlineTab) => `${panel}-${tab}`;

/** The two tabs in the outline's head, one tab stop with the arrows between them. */
export function OutlineTabs({
  tab,
  onTab,
  panel,
}: {
  tab: OutlineTab;
  onTab: (tab: OutlineTab) => void;
  panel: string;
}) {
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    // A tab keeps the focus when it's clicked, so what deletes must not fall through to the board's selection.
    if (e.key === 'Backspace' || e.key === 'Delete') return e.stopPropagation();
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    const other = tab === 'board' ? 'layers' : 'board';
    onTab(other);
    e.currentTarget.querySelector<HTMLElement>(`[data-tab="${other}"]`)?.focus();
  };
  return (
    <div className="outline-tabs" role="tablist" aria-label="Outline views" onKeyDown={onKeyDown}>
      {TABS.map((t) => (
        <button
          key={t.tab}
          type="button"
          role="tab"
          id={tabId(panel, t.tab)}
          data-tab={t.tab}
          aria-selected={t.tab === tab}
          // Only the chosen tab's panel is there to be named.
          aria-controls={t.tab === tab ? panel : undefined}
          tabIndex={t.tab === tab ? 0 : -1}
          onClick={() => onTab(t.tab)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

const ICONS: Record<TreeKind, () => ReactNode> = {
  box: BoxIcon,
  text: TextIcon,
  image: ImageIcon,
  drawing: DraftIcon,
  control: ControlIcon,
  frame: FrameIcon,
};

/** Indenting stops growing here, so a deep page's names stay in sight. */
const DEEPEST = 12;
const INDENT = 10;

const notShown = (n: number) => `${n} more not shown`;

const spoken = (row: TreeRow): string =>
  [row.name, row.tag, row.hidden && 'hidden', row.more && notShown(row.more)].filter(Boolean).join(', ');

interface RowProps {
  row: TreeRow;
  id: string;
  selected: boolean;
  cursor: boolean;
  onToggle: () => void;
  onPick: () => void;
  onPoint: () => void;
}

/** One row: the tree has the focus and the keys, so a row only answers the pointer. */
function LayerRow({ row, id, selected, cursor, onToggle, onPick, onPoint }: RowProps) {
  const Icon = ICONS[row.kind];
  const classes = ['layers-row', cursor && 'is-cursor', row.hidden && 'is-hidden'].filter(Boolean).join(' ');
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the keys are handled on the tree, which has the focus
    // biome-ignore lint/a11y/useFocusableInteractive: an item isn't focused; the tree points at it with aria-activedescendant
    <div
      id={id}
      role="treeitem"
      aria-level={row.depth + 1}
      aria-expanded={row.open ?? undefined}
      aria-selected={selected}
      aria-label={spoken(row)}
      title={row.tag ? `${row.name}  ${row.tag}` : row.name}
      className={classes}
      style={{ paddingLeft: 2 + Math.min(row.depth, DEEPEST) * INDENT }}
      onClick={onPick}
      onPointerEnter={onPoint}
    >
      {/* The pointer's way to open; the keys have the arrows. */}
      <span
        className="layers-arrow"
        aria-hidden="true"
        onClick={(e) => {
          if (row.open === null) return;
          e.stopPropagation();
          onToggle();
        }}
      >
        {row.open !== null && <ChevronIcon />}
      </span>
      <span className="layers-icon">
        <Icon />
      </span>
      <span className="layers-name">{row.name}</span>
      {row.tag && <span className="layers-tag">{row.tag}</span>}
      {row.more && <span className="layers-more">{notShown(row.more)}</span>}
    </div>
  );
}

export interface LayersRefs {
  field: RefObject<HTMLInputElement | null>;
  list: RefObject<HTMLDivElement | null>;
}

const placeOf = (target: EventTarget, refs: LayersRefs): LayersPlace => {
  if (target === refs.field.current) return 'field';
  return target === refs.list.current ? 'tree' : 'other';
};

/** The rows on show: a screen that isn't answering shows none of what was read before. */
const rowsOf = (tree: ElementTreeApi) => (tree.state === 'silent' ? [] : tree.rows);

/** Carries out a key's step, once it is known not to be the board's. */
function carryOut(step: LayersKeyStep, tree: ElementTreeApi, refs: LayersRefs, onClose: () => void): void {
  if (step.kind === 'close') onClose();
  else if (step.kind === 'into-tree') refs.list.current?.focus();
  else if (step.kind === 'move') tree.moveTo(step.to);
  else if (step.kind === 'toggle') tree.toggle(step.id, step.open);
  else if (step.kind === 'pick') tree.pick(step.id);
}

const lettersAt = (target: EventTarget, refs: LayersRefs): Letters => {
  if (refs.field.current) return 'filter';
  return holdsLetters(target) ? 'held' : 'board';
};

/** The panel's keys while the Layers tab shows (layersKeys.ts decides). */
export function useLayersKeys(tree: ElementTreeApi | undefined, onClose: () => void) {
  const refs: LayersRefs = { field: useRef<HTMLInputElement>(null), list: useRef<HTMLDivElement>(null) };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!tree) return;
    const rows = rowsOf(tree);
    const cursor = cursorIn(rows, tree.cursor, tree.selectedId);
    const step = layersKeyStep(e, placeOf(e.target, refs), rows, cursor, lettersAt(e.target, refs));
    if (step.kind === 'none') return;
    e.stopPropagation();
    // The browser goes on to type the letter into the filter, or to press the button.
    if (step.kind === 'press') return;
    if (step.kind === 'to-filter' && refs.field.current) return refs.field.current.focus();
    e.preventDefault();
    carryOut(step, tree, refs, onClose);
  };
  return { ...refs, onKeyDown };
}

const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ block: 'nearest' });

function TreeRows({ tree, list, prefix }: { tree: ElementTreeApi; list: LayersRefs['list']; prefix: string }) {
  const [focused, setFocused] = useState(false);
  const rowId = (id: string) => `${prefix}-${id}`;
  const rows = rowsOf(tree);
  const cursor = cursorIn(rows, tree.cursor, tree.selectedId);
  const revealed = rows.some((r) => r.id === tree.selectedId);
  // Kept in sight as the keys move it, and when a selection made on the page has had its way opened.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the cursor moving
  useEffect(() => {
    if (tree.cursor) scrollTo(rowId(tree.cursor));
  }, [tree.cursor]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the selection, and its row arriving
  useEffect(() => {
    if (tree.selectedId) scrollTo(rowId(tree.selectedId));
  }, [tree.selectedId, revealed]);
  // The row the cursor rests on is outlined on the page while the tree has the keys.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `point` is another function each render
  useEffect(() => {
    if (focused && cursor) tree.point(cursor);
  }, [focused, cursor]);
  return (
    <div
      ref={list}
      className="layers-tree"
      role="tree"
      aria-label="Layers"
      tabIndex={0}
      aria-activedescendant={cursor ? rowId(cursor) : undefined}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        tree.point(null);
      }}
      onPointerLeave={() => tree.point(null)}
    >
      {rows.map((row) => (
        <LayerRow
          key={row.id}
          row={row}
          id={rowId(row.id)}
          selected={row.id === tree.selectedId}
          cursor={row.id === cursor}
          onToggle={() => {
            tree.moveTo(row.id);
            tree.toggle(row.id, !row.open);
          }}
          onPick={() => tree.pick(row.id)}
          onPoint={() => tree.point(row.id)}
        />
      ))}
    </div>
  );
}

const SAYS: Partial<Record<ElementTreeApi['state'], string>> = {
  'no-screen': 'Select a screen to see its layers',
  'app-down': 'Layers need the app running',
  silent: "This screen isn't answering",
};

/** What was left out of the reading, said under the rows. */
function LeftOut({ tree }: { tree: ElementTreeApi }) {
  return (
    <>
      {tree.omitted > 0 && <p className="layers-note">{notShown(tree.omitted)}</p>}
      {tree.stopped && (
        <p className="layers-note">{`Only the first ${MAX_TREE_LOOKED.toLocaleString('en-US')} elements were searched`}</p>
      )}
    </>
  );
}

/**
 * The filter and the tree go when there is no screen to show. Focus on either goes to the tab, not to the page's body,
 * where ⌫ is the board's and would delete what's selected. From the filter, the tab also keeps the letters that follow.
 */
function useFocusKept({ field, list }: LayersRefs) {
  useLayoutEffect(() => {
    const parts: (Element | null)[] = [field.current, list.current];
    const panel = field.current?.closest('section');
    return () => {
      if (!parts.includes(document.activeElement)) return;
      const typing = document.activeElement === parts[0];
      // Once they are out of the document: until then they still have the focus.
      queueMicrotask(() => {
        if (document.activeElement !== document.body) return;
        const tab = panel?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
        tab?.focus();
        if (tab && typing) holdLetters(tab);
      });
    };
  }, [field, list]);
}

function ScreenTree({ tree, field, list }: { tree: ElementTreeApi } & LayersRefs) {
  const prefix = useId();
  useFocusKept({ field, list });
  const silent = tree.state === 'silent';
  const nothing = tree.state === 'ready' && !tree.rows.length && tree.query.trim() !== '';
  return (
    <>
      <p className="layers-screen" title={tree.screenName ?? undefined}>
        {tree.screenName}
      </p>
      <input
        ref={field}
        className="outline-filter"
        type="search"
        value={tree.query}
        onChange={(e) => tree.setQuery(e.target.value)}
        placeholder="Filter layers"
        aria-label="Filter layers"
        autoComplete="off"
        spellCheck={false}
      />
      {silent && (
        <p className="outline-empty" role="status">
          {SAYS.silent}
        </p>
      )}
      {/* There as long as a screen is shown, empty while its page loads or says nothing: taking it away would drop the
          focus to the page's body, where the board's keys are. */}
      <TreeRows tree={tree} list={list} prefix={prefix} />
      {nothing && (
        <p className="outline-empty" role="status">
          Nothing matches
        </p>
      )}
      {!silent && <LeftOut tree={tree} />}
    </>
  );
}

export function LayersTree({ tree, id, field, list }: { tree: ElementTreeApi; id: string } & LayersRefs) {
  const none = tree.state === 'no-screen' || tree.state === 'app-down';
  return (
    <div className="outline-body" id={id} role="tabpanel" aria-labelledby={tabId(id, 'layers')}>
      {none ? (
        <p className="outline-empty" role="status">
          {SAYS[tree.state]}
        </p>
      ) : (
        <ScreenTree tree={tree} field={field} list={list} />
      )}
    </div>
  );
}
