import { describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { DEFAULT_DEVICE } from '../model/viewport.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { atEdge, ElementPointer, elementEndOn, type Spot, wholeScreen } from './pointing.ts';

const frame: FrameModel = { id: 'f', path: '/cards', device: DEFAULT_DEVICE.name, x: 1000, y: 200 };
const size = { width: 400, height: 800 };
const element = (rect: ElementSnapshot['rect']) =>
  ({ page: '/cards', selector: 'button', text: 'Freeze', html: '<button>Freeze</button>', rect }) as ElementSnapshot;

describe('wholeScreen', () => {
  it('is a box covering most of the screen both ways', () => {
    expect(wholeScreen({ width: 400, height: 700 }, size)).toBe(true);
    expect(wholeScreen({ width: 400, height: 60 }, size)).toBe(false);
    expect(wholeScreen({ width: 100, height: 800 }, size)).toBe(false);
  });
});

describe('atEdge', () => {
  const shape = { x: 100, y: 100, width: 400, height: 800, angle: 0 };
  it('is a place within reach of any edge', () => {
    expect(atEdge(shape, { x: 130, y: 104 }, 12)).toBe(true);
    expect(atEdge(shape, { x: 492, y: 500 }, 12)).toBe(true);
    expect(atEdge(shape, { x: 300, y: 890 }, 12)).toBe(true);
  });
  it('is not one further in', () => {
    expect(atEdge(shape, { x: 130, y: 140 }, 12)).toBe(false);
  });
});

describe('elementEndOn', () => {
  it('is an end on the element, with its outline on the board', () => {
    expect(elementEndOn(frame, size, element({ x: 40, y: 300, width: 120, height: 36 }))).toEqual({
      end: {
        item: 'f',
        element: { page: '/cards', selector: 'button', text: 'Freeze', html: '<button>Freeze</button>' },
      },
      box: { x: 1040, y: 500, width: 120, height: 36, angle: 0 },
    });
  });

  it('is nothing for the page itself, a box that is most of the screen, or one out of it', () => {
    expect(elementEndOn(frame, size, null)).toBeNull();
    expect(elementEndOn(frame, size, element({ x: 0, y: 0, width: 400, height: 2000 }))).toBeNull();
    expect(elementEndOn(frame, size, element({ x: 40, y: 900, width: 120, height: 36 }))).toBeNull();
  });
});

/** A screen that answers when told to. */
function screen() {
  const asked: { spot: Spot; answer: (e: ElementSnapshot | null) => void }[] = [];
  const away = vi.fn();
  const at = (spot: Spot) => new Promise<ElementSnapshot | null>((answer) => asked.push({ spot, answer }));
  return { asked, away, pointing: { at, away } };
}
const spot = (x: number, frameId = 'f'): Spot => ({ frameId, x, y: 10 });
const tick = () => new Promise((r) => setTimeout(r));

describe('ElementPointer', () => {
  it('asks one question at a time, the next about where the end is by then', async () => {
    const s = screen();
    const found = vi.fn();
    const pointer = new ElementPointer(s.pointing, found);
    pointer.point(spot(1));
    pointer.point(spot(2));
    pointer.point(spot(3));
    expect(s.asked.map((a) => a.spot.x)).toEqual([1]);
    s.asked[0].answer(null);
    await tick();
    expect(s.asked.map((a) => a.spot.x)).toEqual([1, 3]);
    s.asked[1].answer(element({ x: 0, y: 0, width: 10, height: 10 }));
    await pointer.settled();
    expect(found).toHaveBeenCalledTimes(2);
    expect(found.mock.calls[1][0]).toEqual(spot(3));
  });

  it('tells a screen the end has left it, and drops its late answer', async () => {
    const s = screen();
    const found = vi.fn();
    const pointer = new ElementPointer(s.pointing, found);
    pointer.point(spot(1));
    pointer.point(null);
    expect(s.away).toHaveBeenCalledWith('f');
    s.asked[0].answer(element({ x: 0, y: 0, width: 10, height: 10 }));
    await pointer.settled();
    expect(found).not.toHaveBeenCalled();
  });

  it('asks the screen the end moved on to, not the one it left', async () => {
    const s = screen();
    const found = vi.fn();
    const pointer = new ElementPointer(s.pointing, found);
    pointer.point(spot(1, 'f'));
    pointer.point(spot(5, 'g'));
    expect(s.away).toHaveBeenCalledWith('f');
    s.asked[0].answer(null);
    await tick();
    expect(s.asked[1].spot).toEqual(spot(5, 'g'));
    s.asked[1].answer(null);
    await pointer.settled();
    expect(found).toHaveBeenCalledTimes(1);
    expect(found.mock.calls[0][0].frameId).toBe('g');
  });
});
