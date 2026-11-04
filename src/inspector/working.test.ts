import { describe, expect, it, vi } from 'vitest';
import { WorkingMark } from './working.ts';

const element = (connected = true) => {
  const rect = { x: 1 } as DOMRect;
  return { isConnected: connected, getBoundingClientRect: () => rect, rect } as unknown as Element & { rect: DOMRect };
};

describe('WorkingMark', () => {
  it('draws nothing until told what to follow', () => {
    const draw = vi.fn();
    new WorkingMark(draw, () => element()).update(0);
    expect(draw).not.toHaveBeenCalled();
  });

  it('follows the element, looking it up once', () => {
    const draw = vi.fn();
    const el = element();
    const find = vi.fn(() => el);
    const mark = new WorkingMark(draw, find);
    mark.set('.a');
    mark.update(0);
    mark.update(16);
    expect(draw).toHaveBeenLastCalledWith(el.rect);
    expect(find).toHaveBeenCalledTimes(1);
  });

  it('finds it again after it goes, without searching every frame', () => {
    const draw = vi.fn();
    const find = vi.fn((): Element | null => null);
    const mark = new WorkingMark(draw, find);
    mark.set('.a');
    mark.update(0);
    mark.update(16);
    expect(find).toHaveBeenCalledTimes(1);
    expect(draw).toHaveBeenLastCalledWith(null);
    const back = element();
    find.mockReturnValue(back);
    mark.update(600);
    expect(draw).toHaveBeenLastCalledWith(back.rect);
  });

  it('takes the mark off when the work is over', () => {
    const draw = vi.fn();
    const mark = new WorkingMark(draw, () => element());
    mark.set('.a');
    mark.update(0);
    mark.set(null);
    expect(draw).toHaveBeenLastCalledWith(null);
    draw.mockClear();
    mark.update(16);
    expect(draw).not.toHaveBeenCalled();
  });
});
