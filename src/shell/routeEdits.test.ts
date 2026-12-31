// Edits across the addresses of one param route, over a plain list and what each screen was told.
import { describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { ctx, el as fixture, same } from '../model/editFixtures.ts';
import { type EditPages, editPagesFor, NO_ROUTES } from '../model/editPages.ts';
import { findEdit, originalValue, recordChange, type TrackedEdit } from '../model/edits.ts';
import { undecided } from '../model/editVersions.ts';
import type { ElementSnapshot, ShellMessage } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import {
  applyChange,
  changesInScope,
  choosePage,
  type EditWork,
  followPage,
  forkInto,
  regroup,
  replayIn,
  resetElement,
} from './editOperations.ts';
import { editPreviews } from './editPreviews.ts';
import { editShows } from './restingNeeds.ts';
import { rawCss } from './scaleCore.ts';

const ORDERS = editPagesFor({ paths: ['/orders/new'], patterns: ['/orders/:id'] });
const frame = (id: string, path: string, of?: string) =>
  ({ id, path, device: 'Laptop', x: 0, y: 0, ...(of && { variant: { name: 'V', of } }) }) as FrameModel;
const el = (id: string, page: string, text = `Order ${page}`, cls = 'title') =>
  ({
    ...fixture(id),
    selector: 'h1.title',
    text,
    html: `<h1 class="${cls}">${text}</h1>`,
    page,
    styles: { 'font-size': '16px' },
  }) as unknown as ElementSnapshot;
const FRAMES = [frame('one', '/orders/1'), frame('two', '/orders/2'), frame('new', '/orders/new')];

function setup(frames = FRAMES, pages: EditPages = ORDERS, start: TrackedEdit[] = []) {
  const latest = { current: start };
  const send = vi.fn<(frameId: string, msg: ShellMessage) => void>();
  const inspectors = { send } as unknown as Inspectors;
  const work: EditWork = {
    latest,
    changeEdits: (edit) => {
      latest.current = edit(latest.current);
    },
    inspectors,
    frames,
    previews: editPreviews(frames, inspectors, pages),
    scale: rawCss,
    context: { ...ctx(), pages },
  };
  const told = (id: string) => send.mock.calls.filter(([to]) => to === id).map(([, msg]) => msg);
  return { work, latest, send, told };
}
const pick = (frameId: string, snap: ElementSnapshot) => ({ kind: 'element', frameId, el: snap }) as never;
const made = (id = 'a', group = '', to = '20px', verified?: (t: TrackedEdit) => boolean) =>
  recordChange(
    [],
    el(id, '/orders/1'),
    'font-size',
    same('16px', to),
    same('16px', to),
    ctx(verified),
    null,
    'one',
    group,
  );

describe('an edit on a param route', () => {
  it('previews on the other addresses, which are told they are siblings, and on no other page', () => {
    const { work, told } = setup();
    applyChange(work, pick('one', el('a', '/orders/1')), 'font-size', '20px', null);
    expect(told('one')).toHaveLength(1);
    expect(told('one')[0]).not.toHaveProperty('sibling');
    expect(told('two')).toMatchObject([{ type: 'set-style', id: 'a', value: '20px', sibling: true }]);
    expect(told('new')).toEqual([]);
  });

  it('is one edit, whichever address it is changed on, and keeps the one it was made on', () => {
    const { work, latest, told } = setup();
    applyChange(work, pick('one', el('a', '/orders/1')), 'font-size', '20px', null);
    applyChange(work, pick('two', el('b', '/orders/2')), 'font-size', '24px', null);
    expect(latest.current).toHaveLength(1);
    expect(latest.current[0].edit.element?.page).toBe('/orders/1');
    expect(latest.current[0].edit.changes).toEqual([{ prop: 'font-size', from: '16px', to: '24px' }]);
    expect(told('one').at(-1)).toMatchObject({ id: 'a', value: '24px', sibling: true });
    expect(told('two').at(-1)).toMatchObject({ id: 'a', value: '24px' });
    expect(changesInScope(work, pick('two', el('b', '/orders/2')), null)).toHaveLength(1);
  });

  it('goes from both when it is reset, each found its own way', () => {
    const { work, told } = setup(FRAMES, ORDERS, made());
    resetElement(work, 'a');
    expect(told('one')).toEqual([expect.not.objectContaining({ sibling: true })]);
    expect(told('two')).toMatchObject([{ type: 'reset', id: 'a', sibling: true }]);
  });

  it('is put on a page that loads or goes to another address of it, but not on /orders/new', () => {
    const { work, told, send } = setup(FRAMES, ORDERS, made());
    replayIn(work, 'new', '/orders/3');
    expect(told('new')).toMatchObject([{ type: 'set-style', sibling: true }]);
    expect(told('new')[0]).not.toHaveProperty('moved');
    send.mockClear();
    followPage(work, 'new', '/orders/3');
    expect(told('new')).toMatchObject([{ type: 'set-style', sibling: true, moved: true }]);
    send.mockClear();
    followPage(work, 'two', '/orders/1');
    expect(told('two')).toMatchObject([{ type: 'set-style', moved: true }]);
    expect(told('two')[0]).not.toHaveProperty('sibling');
    send.mockClear();
    followPage(work, 'two', '/orders/new');
    followPage(work, 'two', '/orders/3', () => true);
    expect(send).not.toHaveBeenCalled();
  });

  it('keeps every screen of the route live, and holds back versions made on different addresses', () => {
    const [mine] = made();
    expect(editShows(mine, FRAMES[1], ORDERS)).toBe(true);
    expect(editShows(mine, FRAMES[1])).toBe(false);
    const frames = [...FRAMES, frame('v', '/orders/2', 'two')];
    const { work, latest } = setup(frames);
    applyChange(work, pick('one', el('a', '/orders/1')), 'font-size', '20px', null);
    forkInto(work, FRAMES[1], frames[3]);
    expect(latest.current.map((t) => t.group)).toEqual(['', 'v']);
    expect(undecided(latest.current, undefined, ORDERS).size).toBe(2);
    choosePage(work, 'v', '/orders/2');
    expect(latest.current.map((t) => !!t.notChosen)).toEqual([true, false]);
  });

  it('starts over where it was changed once it is verified', () => {
    const list = made('a', '', '20px');
    const next = el('b', '/orders/2');
    const context = { ...ctx(() => true), pages: ORDERS };
    const [t] = recordChange(list, next, 'font-size', same('20px', '24px'), same('20px', '24px'), context, null, 'two');
    expect(t).toMatchObject({ frameId: 'two', elementId: 'a', edit: { element: { page: '/orders/2' } } });
    expect(t.edit.changes).toEqual([{ prop: 'font-size', from: '20px', to: '24px' }]);
  });
});

describe('findEdit by route', () => {
  it('takes the same selector and kind of element, whatever the record says', () => {
    const list = made();
    expect(findEdit(list, el('b', '/orders/2'), '', ORDERS)).toBe(list[0]);
    expect(originalValue(list, el('b', '/orders/2'), 'font-size', null, '', undefined, ORDERS)).toBe('16px');
    expect(findEdit(list, el('b', '/orders/2', 'x', 'title big'), '', ORDERS)).toBeUndefined();
    expect(findEdit(list, { ...el('b', '/orders/2'), html: '' }, '', ORDERS)).toBeUndefined();
    expect(findEdit(list, el('b', '/orders/2'), 'v', ORDERS)).toBeUndefined();
  });

  it("prefers an edit of the element's own address", () => {
    const own = recordChange([], el('c', '/orders/2'), 'gap', same('0px', '4px'), same('0px', '4px'), ctx())[0];
    expect(findEdit([...made(), own], el('b', '/orders/2'), '', ORDERS)).toBe(own);
  });
});

describe('where no routes were read', () => {
  it('does all of it by address, as before', () => {
    const { work, latest, told, send } = setup(FRAMES, NO_ROUTES);
    applyChange(work, pick('one', el('a', '/orders/1')), 'font-size', '20px', null);
    expect(told('two')).toEqual([]);
    applyChange(work, pick('two', el('b', '/orders/2')), 'font-size', '24px', null);
    expect(latest.current).toHaveLength(2);
    expect(undecided(latest.current, undefined, NO_ROUTES).size).toBe(0);
    for (const [, msg] of send.mock.calls) expect(msg).not.toHaveProperty('sibling');
    send.mockClear();
    replayIn(work, 'two', '/orders/2');
    expect(told('two')).toMatchObject([{ id: 'b' }]);
    send.mockClear();
    followPage(work, 'two', '/orders/1');
    expect(send).not.toHaveBeenCalled();
  });
});

describe('regroup', () => {
  it('puts edits on the addresses that became one page, once the routes are read', () => {
    const { work, told } = setup(FRAMES, ORDERS, made());
    regroup(work, NO_ROUTES);
    expect(told('two')).toMatchObject([{ type: 'set-style', id: 'a', sibling: true }]);
    expect(told('one')).toEqual([]);
    expect(told('new')).toEqual([]);
  });

  it('takes them off again when the route goes, and leaves out what the source has', () => {
    const { work, told } = setup(FRAMES, NO_ROUTES, made());
    regroup(work, ORDERS);
    expect(told('two')).toMatchObject([{ type: 'reset', id: 'a' }]);
    expect(told('one')).toEqual([]);
    const other = setup(FRAMES, ORDERS, made());
    regroup(other.work, NO_ROUTES, () => true);
    expect(other.send).not.toHaveBeenCalled();
  });
});
