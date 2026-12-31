// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Edit } from '../shared/edit.ts';
import { isEdit } from '../shared/editParse.ts';
import type { Inspectors } from '../shell/bridge.ts';
import { renderHook } from '../shell/testRender.ts';
import { useRouteReach } from '../shell/useRouteReach.ts';
import type { FrameModel } from './board.ts';
import { ctx, el, same } from './editFixtures.ts';
import { editPagesFor, NO_ROUTES } from './editPages.ts';
import { recordChange } from './edits.ts';
import { siblingsToAsk, withAlsoOn, withRoute } from './routeReach.ts';

const ORDERS = editPagesFor({ paths: [], patterns: ['/orders/:id'] });
const editOn = (page: string): Edit =>
  recordChange([], { ...el('a'), page }, 'gap', same('0px', '4px'), same('0px', '4px'), ctx())[0].edit;
const frame = (id: string, path: string) => ({ id, path, device: 'Laptop', x: 0, y: 0 }) as FrameModel;
const frames = [frame('a', '/orders/1'), frame('b', '/orders/2'), frame('c', '/orders/2'), frame('d', '/orders/3')];
const connected = { a: true, b: true, c: true, d: true };

describe('what Claude is told of the route', () => {
  it('names it on an edit made on one of its addresses, and changes no other', () => {
    const [on, off] = withRoute([editOn('/orders/1'), editOn('/about')], ORDERS);
    expect(on.element).toMatchObject({ page: '/orders/1', route: '/orders/:id' });
    expect(off.element).not.toHaveProperty('route');
    expect(isEdit(on)).toBe(true);
    const plain = editOn('/orders/1');
    expect(withRoute([plain], NO_ROUTES)[0]).toBe(plain);
  });

  it('asks one screen for each other address, ten at most, and none for a variant', () => {
    const e = editOn('/orders/1');
    expect(siblingsToAsk(e, '', frames, connected, ORDERS).map((s) => s.frameId)).toEqual(['b', 'd']);
    expect(siblingsToAsk(e, '', frames, { ...connected, b: false }, ORDERS).map((s) => s.frameId)).toEqual(['c', 'd']);
    expect(siblingsToAsk(e, 'v', frames, connected, ORDERS)).toEqual([]);
    expect(siblingsToAsk(e, '', frames, connected, NO_ROUTES)).toEqual([]);
    const many = Array.from({ length: 14 }, (_, i) => frame(`m${i}`, `/orders/${i + 10}`));
    const all = Object.fromEntries(many.map((f) => [f.id, true]));
    expect(siblingsToAsk(e, '', many, all, ORDERS)).toHaveLength(10);
  });

  it('names the addresses only where there are some', () => {
    const e = editOn('/orders/1');
    expect(withAlsoOn(e, [])).toBe(e);
    expect(withAlsoOn(e, ['/orders/2']).element).toMatchObject({ alsoOn: ['/orders/2'] });
  });
});

describe('useRouteReach', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** `has`: whether each screen has the element; one left out never answers. */
  function setup(has: Record<string, boolean>, pages = ORDERS) {
    const send = vi.fn((frameId: string, msg: { requestId: string }) => {
      if (!(frameId in has)) return;
      const reply = { type: 'measured', requestId: msg.requestId, found: has[frameId], styles: {}, wanted: {} };
      queueMicrotask(() => hook.result.current.answered(reply as never));
    });
    const hook = renderHook(() => useRouteReach({ send } as unknown as Inspectors, frames, connected, pages));
    return { send, told: (list: Edit[]) => hook.result.current.told(list, () => '') };
  }

  it('lists the addresses that have the element, not one that has not or does not answer', async () => {
    const h = setup({ b: true, d: false });
    expect((await h.told([editOn('/orders/1')]))[0].element?.alsoOn).toEqual(['/orders/2']);
    expect(h.send).toHaveBeenCalledWith('b', expect.objectContaining({ type: 'measure', sibling: true, want: {} }));
    const silent = setup({ d: true }).told([editOn('/orders/1')]);
    await vi.advanceTimersByTimeAsync(700);
    expect((await silent)[0].element?.alsoOn).toEqual(['/orders/3']);
  });

  it('asks nothing and answers at once where no edit is on a route', () => {
    const h = setup({ b: true }, NO_ROUTES);
    const list = [editOn('/orders/1')];
    expect(h.told(list)).toEqual(list);
    expect(h.send).not.toHaveBeenCalled();
  });
});
