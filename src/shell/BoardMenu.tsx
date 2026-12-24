import { useEffect } from 'react';
import { flushSync } from 'react-dom';
import { MAX_SCREENS } from '../shared/proposal.ts';
import type { ClickedElement } from '../shared/protocol.ts';
import type { CanvasItem, FrameModel } from './board.ts';
import { boardClipboard, type Clip, whyNotPasted } from './boardClipboard.ts';
import { ContextMenu } from './ContextMenu.tsx';
import {
  boardEntries,
  docEntries,
  type ElementMenuActions,
  FULL_BOARD,
  headingEntries,
  lineEntries,
  type MenuAt,
  type MenuEntry,
  menuFits,
  noteEntries,
  type ScreenMenuActions,
  screenEntries,
  titled,
  withElement,
} from './contextMenu.ts';
import type { BoardDomain, ClaudeDomain, SelectionDomain, ViewDomain } from './domains.ts';
import { whyNoDocCopy, whyNotDuplicated } from './duplicates.ts';
import { menuTitle } from './menuTitle.ts';
import type { Ready } from './ready.ts';
import { whyNoSizes } from './sizeSets.ts';

export interface BoardMenuProps {
  ready: Ready;
  view: Pick<
    ViewDomain,
    'menu' | 'closeMenu' | 'takeUpMenu' | 'run' | 'store' | 'setTool' | 'uiHidden' | 'showUiThen' | 'setPanelView'
  >;
  board: Pick<
    BoardDomain,
    | 'duplicate'
    | 'duplicateDoc'
    | 'copy'
    | 'paste'
    | 'duplicateAsVariant'
    | 'addSizes'
    | 'detachSizes'
    | 'resizeFrame'
    | 'navigate'
    | 'fitFrame'
    | 'updateFrame'
    | 'updateNote'
    | 'updateHeading'
    | 'updateDoc'
    | 'setEditingNote'
    | 'setOpenDoc'
    | 'deleteItem'
    | 'sizes'
    | 'docs'
    | 'newScreen'
  >;
  selection: Pick<SelectionDomain, 'canvasSel' | 'selectClicked'>;
  claude: Pick<ClaudeDomain, 'focusAsk' | 'runs'>;
}

type Parts = BoardMenuProps;

/** Copying what's selected's name and asking about it: for the screen, and for an element of its page. */
function selectionActions({ view, claude }: Parts) {
  // Both work through the panel and the ask box, which hiding the interface takes away: choosing one shows them again.
  const whenShown = (act: () => void) => () => (view.uiHidden ? view.showUiThen(act) : act());
  return {
    copyName: whenShown(() => view.run('copy-name')),
    askClaude: claude.runs.unavailable
      ? undefined
      : whenShown(() => {
          view.setTool('inspect');
          claude.focusAsk();
        }),
  };
}

/** The same two for the element the menu was opened on, once it is what's selected. */
function elementActions(frameId: string, element: ClickedElement, parts: Parts): ElementMenuActions {
  const { copyName, askClaude } = selectionActions(parts);
  const onIt = (act: () => void) => () => parts.selection.selectClicked(frameId, element, act);
  return {
    copyName: onIt(() => {
      // The panel's name control does the copying, and while Claude works a pick leaves its conversation showing.
      flushSync(() => parts.view.setPanelView('design'));
      copyName();
    }),
    askClaude: askClaude && onIt(askClaude),
  };
}

function screenActions(frame: FrameModel, parts: Parts): ScreenMenuActions {
  const { ready, board } = parts;
  const { id, path } = frame;
  const items = ready.board;
  return {
    whyNot: {
      duplicate: whyNotDuplicated(items, { kind: 'frame', id }, board.sizes),
      paste: pasteWhy(items, board.sizes),
      sizes: (devices) => whyNoSizes(items, frame, devices, board.sizes),
    },
    duplicate: () => board.duplicate({ kind: 'frame', id }),
    copy: () => board.copy({ kind: 'frame', id }),
    paste: () => board.paste(),
    duplicateAsVariant: () => board.duplicateAsVariant(id),
    addSizes: (devices) => board.addSizes(id, devices),
    resize: (device) => board.resizeFrame(id, device),
    reload: () => board.navigate(id, path),
    fitHeight: () => board.fitFrame(id),
    setReady: (ready) => board.updateFrame(id, { ready }),
    detach: () => board.detachSizes(id),
    ...selectionActions(parts),
    remove: () => board.deleteItem({ kind: 'frame', id }),
  };
}

/**
 * What Paste is judged by: this tab's copy, if it made one. With none the system clipboard may still hold one from
 * another tab, which can't be looked at without a read that may ask the person, so Paste stays on and says on click.
 */
const menuClip = (): Clip | null => boardClipboard.get();
const pasteWhy = (items: Parameters<typeof whyNotPasted>[0], sizes: Parameters<typeof whyNotPasted>[2]) => {
  const clip = menuClip();
  return clip ? whyNotPasted(items, clip, sizes) : null;
};

const duplicateOrWhy = (why: string | null, duplicate: () => void) => (why ? { whyNotDuplicated: why } : { duplicate });

/** The entries for what was right-clicked, or null when it's no longer on the board. */
function entriesFor(item: CanvasItem | null, parts: Parts, menuAt: MenuAt): MenuEntry[] | null {
  const entries = bareEntriesFor(item, parts, menuAt);
  if (!entries || !item) return entries;
  const whole = titled(menuTitle(item, parts.ready.board, parts.board.docs.bySlug), entries);
  const { element } = menuAt;
  return element ? withElement(element, elementActions(item.id, element, parts), whole) : whole;
}

/** The menu of open canvas: what goes on the board, at the spot it was opened on where that means something. */
function emptyEntries(parts: Parts, menuAt?: { x: number; y: number }): MenuEntry[] {
  const { ready, view, board } = parts;
  const at = menuAt && { x: menuAt.x, y: menuAt.y };
  return boardEntries(
    view.run,
    { run: () => board.paste(at), why: pasteWhy(ready.board, board.sizes) },
    {
      run: () => {
        if (at) board.newScreen.drawHere(at);
      },
      why: ready.board.frames.length >= MAX_SCREENS ? FULL_BOARD : null,
    },
  );
}

function bareEntriesFor(item: CanvasItem | null, parts: Parts, menuAt?: { x: number; y: number }): MenuEntry[] | null {
  const { ready, board } = parts;
  const items = ready.board;
  if (!item) return emptyEntries(parts, menuAt);
  if (item.kind === 'connector')
    return items.connectors.some((c) => c.id === item.id) ? lineEntries(() => board.deleteItem(item)) : null;
  if (item.kind === 'frame') {
    const frame = items.frames.find((f) => f.id === item.id);
    return frame ? screenEntries(frame, items.frames, screenActions(frame, parts)) : null;
  }
  if (item.kind === 'note') {
    const note = items.notes.find((n) => n.id === item.id);
    return note
      ? noteEntries({
          open: () => board.setEditingNote(note.id),
          ...duplicateOrWhy(whyNotDuplicated(items, item, board.sizes), () => board.duplicate(item)),
          copy: () => board.copy(item),
          paste: () => board.paste(),
          whyNotPasted: pasteWhy(items, board.sizes),
          hiddenFromAI: !!note.hiddenFromAI,
          setHiddenFromAI: (hiddenFromAI) => board.updateNote(note.id, { hiddenFromAI }),
          remove: () => board.deleteItem(item),
        })
      : null;
  }
  if (item.kind === 'heading') {
    const heading = items.headings?.find((h) => h.id === item.id);
    return heading
      ? headingEntries({
          open: () => board.setEditingNote(heading.id),
          ...duplicateOrWhy(whyNotDuplicated(items, item, board.sizes), () => board.duplicate(item)),
          copy: () => board.copy(item),
          paste: () => board.paste(),
          whyNotPasted: pasteWhy(items, board.sizes),
          remove: () => board.deleteItem(item),
        })
      : null;
  }
  const doc = items.docs?.find((d) => d.id === item.id);
  return doc
    ? docEntries({
        open: () => board.setOpenDoc({ id: doc.id, edit: false }),
        edit: () => board.setOpenDoc({ id: doc.id, edit: true }),
        ...duplicateOrWhy(whyNoDocCopy(items, doc, board.sizes), () => board.duplicateDoc(doc.id)),
        hiddenFromAI: !!doc.hiddenFromAI,
        setHiddenFromAI: (hiddenFromAI) => board.updateDoc(doc.id, { hiddenFromAI }),
        remove: () => board.deleteItem(item),
      })
    : null;
}

const LABELS: Record<CanvasItem['kind'], string> = {
  frame: 'Screen',
  note: 'Note',
  doc: 'Document',
  heading: 'Heading',
  connector: 'Line',
};

/** The right-click menu, for what it was opened on; it goes when that's no longer what's selected. */
export function BoardMenu(parts: BoardMenuProps) {
  const { menu, closeMenu, store, takeUpMenu } = parts.view;
  const item = menu?.item ?? null;
  const entries = menu && menuFits(menu, parts.selection.canvasSel) ? entriesFor(item, parts, menu) : null;
  const stale = !!menu && !entries;
  useEffect(() => {
    if (stale) closeMenu();
  }, [stale, closeMenu]);
  if (!menu || !entries) return null;
  return (
    <ContextMenu
      key={`${menu.x}:${menu.y}:${item?.kind}:${item?.id}`}
      at={menu}
      fromScreen={!!menu.fromScreen}
      byKey={!!menu.byKey}
      onTakeUp={takeUpMenu}
      label={item ? LABELS[item.kind] : 'Board'}
      entries={entries}
      store={store}
      onClose={closeMenu}
    />
  );
}
