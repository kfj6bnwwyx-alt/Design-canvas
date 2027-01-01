// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { el, same } from '../model/editFixtures.ts';
import { NO_ROUTES } from '../model/editPages.ts';
import { recordChange, type TrackedEdit } from '../model/edits.ts';
import type { Edit, EditStatus } from '../shared/edit.ts';
import { renderHook } from './testRender.ts';
import { useEditSending } from './useEditSending.ts';
import { useTakenBack } from './useTakenBack.ts';

const FONT = 'font-size' as const;
const context = { framework: 'unknown', css: 'none', idFor: (id: string) => `e_${id}` } as const;
const edit = (id: string, group = ''): TrackedEdit =>
  recordChange([], el(id), FONT, same('16px', '20px'), same('16px', '20px'), context, null, group || 'f1', group)[0];
const frame = { id: 'v', path: '/', device: 'Laptop', x: 0, y: 0, variant: { name: 'V', of: 'f1' } } as FrameModel;

/** `a` is sent and stands so; `b` never was; `v` is the variant's, sent and waiting. The server takes back, or not. */
function setup(status: EditStatus, lets: boolean) {
  const list = [edit('a'), edit('b'), { ...edit('b', 'v'), edit: { ...edit('b', 'v').edit, id: 'e_v' } }];
  const at = (t: TrackedEdit, s: EditStatus) => ({ ...t.edit, status: s }) as Edit;
  const sent = { e_a: at(list[0], status), e_v: at(list[2], 'pending') };
  const order: string[] = [];
  const did = (what: string) => vi.fn(() => void order.push(what));
  const edits = {
    edits: list,
    choose: vi.fn(() => list),
    leavingWith: (elementId: string) => list.filter((t) => t.elementId === elementId).map((t) => t.edit.id),
    removeGroup: did('removed'),
    reopen: did('reopened'),
    resetAll: did('reset all'),
    resetElement: did('reset'),
  };
  const sentEdits = {
    sent,
    send: vi.fn(async () => true),
    withdraw: vi.fn(async () => {
      order.push('withdrew');
      return lets;
    }),
  };
  const options = { frames: [frame], connected: {}, detached: {}, pages: NO_ROUTES, told: (all: Edit[]) => all };
  const view = renderHook(() => useEditSending({ ...options, edits, sentEdits } as never));
  const run = async (use: (api: ReturnType<typeof useEditSending>) => unknown) => {
    await act(async () => void (await use(view.result.current)));
    return order;
  };
  return { edits, sentEdits, run };
}

describe('discarding an edit that waits at Claude', () => {
  it('leaves it on the board where it isn’t let go of, whichever way it is discarded', async () => {
    const remove = vi.fn(() => true);
    for (const discard of [
      (api) => api.resetElement('a'),
      (api) => api.resetAll(),
      (api) => api.deleteVariant(frame, remove),
      (api) => api.sendVersion('gone'),
    ] satisfies ((api: ReturnType<typeof useEditSending>) => unknown)[]) {
      const { edits, run } = setup('pending', false);
      await run(discard);
      for (const drop of [edits.resetElement, edits.resetAll, edits.removeGroup, edits.choose])
        expect(drop).not.toHaveBeenCalled();
    }
    expect(remove).not.toHaveBeenCalled();
  });

  it('takes it off once it is let go of', async () => {
    const { sentEdits, run } = setup('pending', true);
    expect(await run((api) => api.resetElement('a'))).toEqual(['withdrew', 'reset']);
    expect(sentEdits.withdraw).toHaveBeenCalledWith(['e_a']);
    expect(await setup('pending', true).run((api) => api.resetAll())).toEqual(['withdrew', 'reset all']);
    const remove = vi.fn(() => true);
    expect(await setup('pending', true).run((api) => api.deleteVariant(frame, remove))).toEqual([
      'withdrew',
      'removed',
    ]);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('is at once for one that never was sent, or that is in the source', async () => {
    const { edits, sentEdits, run } = setup('verified', false);
    await run((api) => {
      api.resetElement('a');
      expect(edits.resetElement).toHaveBeenCalledWith('a');
    });
    expect(sentEdits.withdraw).toHaveBeenCalledWith(['e_a']);
  });

  it('leaves the variant’s edits where its screen stays', async () => {
    const { edits, run } = setup('pending', true);
    await run((api) => api.deleteVariant(frame, () => false));
    expect(edits.removeGroup).not.toHaveBeenCalled();
  });

  it('sends no version while the others can’t be taken back', async () => {
    const { edits, sentEdits, run } = setup('verified', false);
    const other = { ...frame, id: 'f1', variant: undefined } as FrameModel;
    frame.path = '/';
    const shown = { frames: [other, frame] };
    const view = renderHook(() =>
      useEditSending({
        ...shown,
        connected: {},
        detached: {},
        pages: NO_ROUTES,
        told: (l: Edit[]) => l,
        edits,
        sentEdits,
      } as never),
    );
    await act(() => view.result.current.sendVersion('f1'));
    expect(sentEdits.withdraw).toHaveBeenCalledWith(['e_v']);
    expect(edits.choose).not.toHaveBeenCalled();
    expect(sentEdits.send).not.toHaveBeenCalled();
    await run(() => {});
  });
});

it('says of an undo Claude’s edits couldn’t be taken back for that they may still be applied', async () => {
  const a = edit('a');
  const sent = { e_a: { ...a.edit, status: 'pending' } as Edit };
  const view = renderHook(() => useTakenBack([], { sent, takeBack: async () => null }));
  await act(() => view.result.current.undone([a], []));
  expect(view.result.current.notes).toMatchObject([{ id: 'e_a', outcome: 'kept', was: a }]);
});
