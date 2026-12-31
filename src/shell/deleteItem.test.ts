import { describe, expect, it, vi } from 'vitest';
import type { Board, CanvasItem, FrameModel } from '../model/board.ts';
import { deleteItem } from './deleteItem.ts';
import type { Selection } from './selection.ts';

const frame = (id: string, more: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path: '/',
  device: 'Mobile',
  x: 0,
  y: 0,
  ...more,
});

function parts(board: Board, selected: CanvasItem | null, activeId = '') {
  return {
    boards: { board, removeItem: vi.fn(() => true) },
    selection: {
      selection: selected as Selection | null,
      canvasSel: selected,
      activeId,
      setActiveId: vi.fn(),
      setSelection: vi.fn(),
    },
    sending: { deleteVariant: vi.fn((_f: FrameModel, remove: () => boolean) => void remove()) },
  };
}

describe('deleteItem', () => {
  const board: Board = {
    frames: [frame('a'), frame('v', { variant: { name: 'V', of: 'a' } })],
    notes: [],
    connectors: [],
  };

  it('deletes the item it is given, whatever is selected, and leaves that selection alone', () => {
    const p = parts(board, { kind: 'frame', id: 'a' }, 'a');
    deleteItem({ kind: 'frame', id: 'v' }, p);
    expect(p.boards.removeItem).toHaveBeenCalledWith({ kind: 'frame', id: 'v' });
    expect(p.sending.deleteVariant).toHaveBeenCalledWith(board.frames[1], expect.any(Function));
    expect(p.selection.setSelection).not.toHaveBeenCalled();
    expect(p.selection.setActiveId).not.toHaveBeenCalled();
  });

  it('clears the selection and the active screen when they were what went', () => {
    const p = parts(board, { kind: 'frame', id: 'a' }, 'a');
    deleteItem({ kind: 'frame', id: 'a' }, p);
    expect(p.selection.setSelection).toHaveBeenCalledWith(null);
    expect(p.selection.setActiveId).toHaveBeenCalledWith('');
    expect(p.sending.deleteVariant).not.toHaveBeenCalled();
  });

  it('clears an element selected in a screen that went', () => {
    const p = parts(board, null);
    p.selection.selection = { kind: 'element', frameId: 'v' } as unknown as Selection;
    deleteItem({ kind: 'frame', id: 'v' }, p);
    expect(p.selection.setSelection).toHaveBeenCalledWith(null);
  });

  it('leaves a variant whose edits Claude couldn’t be kept from where it is, and what is selected', () => {
    const p = parts(board, { kind: 'frame', id: 'v' }, 'v');
    p.sending.deleteVariant.mockImplementation(() => {});
    deleteItem({ kind: 'frame', id: 'v' }, p);
    expect(p.boards.removeItem).not.toHaveBeenCalled();
    expect(p.selection.setSelection).not.toHaveBeenCalled();
    expect(p.selection.setActiveId).not.toHaveBeenCalled();
  });

  it('does nothing more when nothing went (the last screen stays)', () => {
    const p = parts(board, { kind: 'frame', id: 'a' }, 'a');
    p.boards.removeItem.mockReturnValue(false);
    deleteItem({ kind: 'frame', id: 'a' }, p);
    expect(p.selection.setSelection).not.toHaveBeenCalled();
  });
});
