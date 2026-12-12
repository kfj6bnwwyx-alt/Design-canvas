import { useEffect } from 'react';
import type { CanvasItem, FrameModel } from './board.ts';
import { boardClipboard, whyNotPasted } from './boardClipboard.ts';
import { ContextMenu } from './ContextMenu.tsx';
import {
  boardEntries,
  docEntries,
  lineEntries,
  type MenuEntry,
  menuFits,
  noteEntries,
  type ScreenMenuActions,
  screenEntries,
} from './contextMenu.ts';
import type { BoardDomain, ClaudeDomain, SelectionDomain, ViewDomain } from './domains.ts';
import { whyNotDuplicated } from './duplicates.ts';
import type { Ready } from './ready.ts';
import { whyNoSizes } from './sizeSets.ts';

export interface BoardMenuProps {
  ready: Ready;
  view: Pick<ViewDomain, 'menu' | 'closeMenu' | 'takeUpMenu' | 'run' | 'store' | 'setTool' | 'uiHidden'>;
  board: Pick<
    BoardDomain,
    | 'duplicate'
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
    | 'updateDoc'
    | 'setEditingNote'
    | 'setOpenDoc'
    | 'deleteItem'
    | 'sizes'
  >;
  selection: Pick<SelectionDomain, 'canvasSel'>;
  claude: Pick<ClaudeDomain, 'focusAsk' | 'runs'>;
}

type Parts = Omit<BoardMenuProps, 'selection'>;

function screenActions(frame: FrameModel, { ready, view, board, claude }: Parts): ScreenMenuActions {
  const { id, path } = frame;
  const shown = !view.uiHidden;
  const items = ready.board;
  return {
    whyNot: {
      duplicate: whyNotDuplicated(items, { kind: 'frame', id }, board.sizes),
      paste: whyNotPasted(items, boardClipboard.get(), board.sizes),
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
    // Both work through what the panel and the ask box show, which hiding the interface takes away.
    copyName: shown ? () => view.run('copy-name') : undefined,
    askClaude:
      shown && !claude.runs.unavailable
        ? () => {
            view.setTool('inspect');
            claude.focusAsk();
          }
        : undefined,
    remove: () => board.deleteItem({ kind: 'frame', id }),
  };
}

const duplicateOrWhy = (why: string | null, duplicate: () => void) => (why ? { whyNotDuplicated: why } : { duplicate });

/** The entries for what was right-clicked, or null when it's no longer on the board. */
function entriesFor(item: CanvasItem | null, parts: Parts, menuAt?: { x: number; y: number }): MenuEntry[] | null {
  const { ready, view, board } = parts;
  const items = ready.board;
  if (!item) {
    const at = menuAt && { x: menuAt.x, y: menuAt.y };
    return boardEntries(view.run, {
      run: () => board.paste(at),
      why: whyNotPasted(items, boardClipboard.get(), board.sizes),
    });
  }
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
          whyNotPasted: whyNotPasted(items, boardClipboard.get(), board.sizes),
          hiddenFromAI: !!note.hiddenFromAI,
          setHiddenFromAI: (hiddenFromAI) => board.updateNote(note.id, { hiddenFromAI }),
          remove: () => board.deleteItem(item),
        })
      : null;
  }
  const doc = items.docs?.find((d) => d.id === item.id);
  return doc
    ? docEntries({
        open: () => board.setOpenDoc({ id: doc.id, edit: false }),
        edit: () => board.setOpenDoc({ id: doc.id, edit: true }),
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
  connector: 'Line',
};

/** The right-click menu, for what it was opened on; it goes when that's no longer what's selected. */
export function BoardMenu({ selection, ...parts }: BoardMenuProps) {
  const { menu, closeMenu, store, takeUpMenu } = parts.view;
  const item = menu?.item ?? null;
  const entries = menu && menuFits(menu, selection.canvasSel) ? entriesFor(item, parts, menu) : null;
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
