import { describe, expect, it, vi } from 'vitest';
import { FULL_BOARD } from '../model/duplicates.ts';
import { type ActionContext, runCanvasAction } from './canvasActions.ts';
import { itemDrag } from './itemDrag.ts';
import { screenDraw } from './screenDraw.ts';

const context = () =>
  ({
    undo: vi.fn(),
    redo: vi.fn(),
    help: false,
    tool: 'inspect',
    setTool: vi.fn(),
    say: vi.fn(),
    boards: { board: { frames: [] } },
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

describe('runCanvasAction Comment', () => {
  it('shows the threads on every press, the tool already chosen or not', () => {
    const ctx = { ...context(), tool: 'comment' as const, show: vi.fn(), showThreads: vi.fn() };
    runCanvasAction('tool-comment', ctx);
    runCanvasAction('tool-comment', ctx);
    expect(ctx.showThreads).toHaveBeenCalledTimes(2);
  });
});

describe('runCanvasAction outline', () => {
  it('opens and closes the outline', () => {
    const ctx = context();
    runCanvasAction('toggle-outline', ctx);
    expect(ctx.toggleOutline).toHaveBeenCalledOnce();
  });
});

describe('runCanvasAction with a screen being drawn', () => {
  it.each(['undo', 'redo', 'deselect'] as const)('%s drops the rectangle and does nothing else', (action) => {
    const ctx = context();
    const stop = vi.fn();
    screenDraw.begin(stop);
    runCanvasAction(action, ctx);
    expect(stop).toHaveBeenCalledOnce();
    expect(ctx.undo).not.toHaveBeenCalled();
    expect(ctx.redo).not.toHaveBeenCalled();
    expect(ctx.setTool).not.toHaveBeenCalled();
    expect(ctx.selection.clearSelection).not.toHaveBeenCalled();
  });

  it('puts the Draw tool down on Esc with nothing pending', () => {
    const ctx = { ...context(), tool: 'draw' as const };
    runCanvasAction('deselect', ctx);
    expect(ctx.setTool).toHaveBeenCalledExactlyOnceWith('inspect');
    expect(ctx.selection.clearSelection).not.toHaveBeenCalled();
  });

  it('takes the Draw tool, or says why not on a full board', () => {
    const ctx = context();
    runCanvasAction('tool-draw', ctx);
    expect(ctx.setTool).toHaveBeenCalledExactlyOnceWith('draw');
    const full = context();
    const frames = Array.from({ length: 50 }, () => ({}));
    full.boards = { board: { frames } } as unknown as ActionContext['boards'];
    runCanvasAction('tool-draw', full);
    expect(full.setTool).not.toHaveBeenCalled();
    expect(full.say).toHaveBeenCalledExactlyOnceWith(FULL_BOARD);
  });
});

describe('runCanvasAction stepping through', () => {
  it.each(['delete', 'undo', 'zoom-fit', 'deselect'] as const)('%s does nothing', (action) => {
    const ctx = {
      ...context(),
      stepping: true,
      actions: { deleteSelected: vi.fn() },
      camera: { animateTo: vi.fn(), fitting: vi.fn() },
      drawn: { frames: [] },
    } as unknown as ActionContext;
    runCanvasAction(action, ctx);
    expect(ctx.actions.deleteSelected).not.toHaveBeenCalled();
    expect(ctx.undo).not.toHaveBeenCalled();
    expect(ctx.camera.fitting).not.toHaveBeenCalled();
    expect(ctx.camera.animateTo).not.toHaveBeenCalled();
    expect(ctx.commentFlow.dismiss).not.toHaveBeenCalled();
    expect(ctx.selection.clearSelection).not.toHaveBeenCalled();
  });

  it('is started by its action', () => {
    const ctx = { ...context(), stepThrough: vi.fn() };
    runCanvasAction('step-through', ctx);
    expect(ctx.stepThrough).toHaveBeenCalledOnce();
  });
});
