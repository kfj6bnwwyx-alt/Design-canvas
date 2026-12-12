import { describe, expect, it, vi } from 'vitest';
import { type ActionContext, runCanvasAction } from './canvasActions.ts';
import { itemDrag } from './itemDrag.ts';

const context = () =>
  ({
    undo: vi.fn(),
    redo: vi.fn(),
    help: false,
    toggleOutline: vi.fn(),
    commentFlow: { dismiss: vi.fn(() => false) },
    selection: { clearSelection: vi.fn(), elementSel: null, selection: null },
  }) as unknown as ActionContext;

describe('runCanvasAction mid-drag', () => {
  it.each(['undo', 'redo', 'deselect'] as const)('%s cancels a drag and does nothing else', (action) => {
    const ctx = context();
    const stop = vi.fn();
    itemDrag.begin(stop);
    runCanvasAction(action, ctx);
    expect(stop).toHaveBeenCalledOnce();
    expect(ctx.undo).not.toHaveBeenCalled();
    expect(ctx.redo).not.toHaveBeenCalled();
    expect(ctx.selection.clearSelection).not.toHaveBeenCalled();
  });

  it('undoes as usual with nothing dragged', () => {
    const ctx = context();
    runCanvasAction('undo', ctx);
    expect(ctx.undo).toHaveBeenCalledOnce();
  });
});

describe('runCanvasAction outline', () => {
  it('opens and closes the outline', () => {
    const ctx = context();
    runCanvasAction('toggle-outline', ctx);
    expect(ctx.toggleOutline).toHaveBeenCalledOnce();
  });
});
