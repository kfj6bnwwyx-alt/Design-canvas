import { describe, expect, it, vi } from 'vitest';
import { clampDocWidth, clampFrameHeight } from '../model/board.ts';
import { heightDrag, moveDrag, widthDrag } from './dragKinds.ts';

describe('moveDrag', () => {
  const item = { kind: 'frame' as const, id: 'f1' };

  it('draws the origin moved by the pointer, and commits where it was let go', () => {
    const onMove = vi.fn();
    const drag = moveDrag(item, { x: 100, y: 50 }, true, onMove);
    const last = drag.changeAt(10, -5);
    expect(last).toEqual({ item, x: 110, y: 45, alone: true });
    drag.commit(last);
    expect(onMove).toHaveBeenCalledWith(item, 110, 45, true);
  });

  it('commits nothing for a resize', () => {
    const onMove = vi.fn();
    moveDrag(item, { x: 0, y: 0 }, false, onMove).commit({ item, size: 300 });
    expect(onMove).not.toHaveBeenCalled();
  });
});

describe('heightDrag', () => {
  it('follows the pointer down, within the limits, and commits the height', () => {
    const onHeight = vi.fn();
    const drag = heightDrag({ id: 'f1' }, 600, onHeight);
    expect(drag.item).toEqual({ kind: 'frame', id: 'f1' });
    const last = drag.changeAt(999, 40);
    expect(last).toEqual({ item: drag.item, size: clampFrameHeight(640) });
    drag.commit(last);
    expect(onHeight).toHaveBeenCalledWith('f1', clampFrameHeight(640));
  });

  it('commits nothing for a move', () => {
    const onHeight = vi.fn();
    heightDrag({ id: 'f1' }, 600, onHeight).commit({ item: { kind: 'frame', id: 'f1' }, x: 1, y: 2 });
    expect(onHeight).not.toHaveBeenCalled();
  });
});

describe('widthDrag', () => {
  it('follows the pointer across, within the limits, and commits the width', () => {
    const onWidth = vi.fn();
    const drag = widthDrag({ id: 'd1', width: 400 }, onWidth);
    expect(drag.item).toEqual({ kind: 'doc', id: 'd1' });
    const last = drag.changeAt(-30, 999);
    expect(last).toEqual({ item: drag.item, size: clampDocWidth(370) });
    drag.commit(last);
    expect(onWidth).toHaveBeenCalledWith('d1', clampDocWidth(370));
  });
});
