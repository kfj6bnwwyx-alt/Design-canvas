import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { ctx, el as fixture, same } from '../model/editFixtures.ts';
import { changeKey, recordChange, type TrackedEdit } from '../model/edits.ts';
import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import {
  applyChange,
  changesInScope,
  choosePage,
  type EditWork,
  forkInto,
  proposeChange,
  reopenPage,
  replayIn,
  resetElement,
  resetEverything,
  restoreList,
} from './editOperations.ts';
import { editPreviews } from './editPreviews.ts';
import { rawCss } from './scaleCore.ts';

const frame = (id: string, path = '/', variantOf?: string): FrameModel =>
  ({
    id,
    path,
    device: 'Laptop',
    x: 0,
    y: 0,
    ...(variantOf && { variant: { name: 'V', of: variantOf } }),
  }) as FrameModel;

const FONT: StyleProp = 'font-size';
const el = (id: string, page = '/') =>
  ({ ...fixture(id), page, styles: { 'font-size': '16px' } }) as unknown as ElementSnapshot;

/** The operations over a plain list, and what each screen was told. */
function setup(frames: FrameModel[], start: TrackedEdit[] = []) {
  const latest = { current: start };
  const send = vi.fn();
  const inspectors = { send } as unknown as Inspectors;
  const work: EditWork = {
    latest,
    changeEdits: (edit) => {
      latest.current = edit(latest.current);
    },
    inspectors,
    frames,
    previews: editPreviews(frames, inspectors),
    scale: rawCss,
    context: ctx(),
  };
  return { work, latest, send };
}

const sentTo = (send: ReturnType<typeof vi.fn>, frameId: string) =>
  send.mock.calls.filter(([id]) => id === frameId).map(([, msg]) => msg);

/** An edit of `.card > .header`'s font size, as a screen in `group` has it. */
function editOf(id = 'a', group = '', to = '20px', page = '/'): TrackedEdit {
  const element = el(id, page);
  return recordChange([], element, FONT, same('16px', to), same('16px', to), ctx(), null, group || 'f1', group)[0];
}

let two: ReturnType<typeof setup>;

beforeEach(() => {
  two = setup([frame('f1'), frame('f2')]);
});

describe('applyChange', () => {
  const sel = { kind: 'element', frameId: 'f1', el: el('a') } as never;

  it('previews in every screen on the page, and records the change', () => {
    applyChange(two.work, sel, FONT, '20px', null);
    for (const id of ['f1', 'f2']) expect(sentTo(two.send, id)[0]).toMatchObject({ type: 'set-style', value: '20px' });
    expect(two.latest.current).toHaveLength(1);
    expect(two.latest.current[0].values[changeKey(FONT, null)]).toEqual({ from: '16px', to: '20px' });
  });

  it('takes the preview off when the value goes back to the original, and drops the edit', () => {
    applyChange(two.work, sel, FONT, '20px', null);
    two.send.mockClear();
    applyChange(two.work, sel, FONT, '16px', null);
    expect(sentTo(two.send, 'f1')[0]).toMatchObject({ type: 'set-style', value: null });
    expect(two.latest.current).toEqual([]);
  });

  it('still previews in the screen it was changed in when that has moved to another page', () => {
    const { work, send } = setup([frame('f1', '/other'), frame('f2')]);
    applyChange(work, sel, FONT, '20px', null);
    expect(sentTo(send, 'f1')).toHaveLength(1);
    expect(sentTo(send, 'f2')).toHaveLength(1);
  });

  it("keeps a variant's change to the variant", () => {
    const { work, send, latest } = setup([frame('f1'), frame('v', '/', 'f1')]);
    applyChange(work, { kind: 'element', frameId: 'v', el: el('a') } as never, FONT, '20px', null);
    expect(sentTo(send, 'f1')).toEqual([]);
    expect(sentTo(send, 'v')).toHaveLength(1);
    expect(latest.current[0].group).toBe('v');
  });

  describe('once the edit has verified', () => {
    // The source holds 20px now (the page shows it with no preview), and the selection's snapshot shows it too.
    const inSource = { ...el('a'), styles: { 'font-size': '20px' } } as unknown as ElementSnapshot;
    const verifiedSetup = () => {
      const s = setup([frame('f1'), frame('f2')], [editOf('a')]);
      s.work.context = ctx(() => true);
      return s;
    };
    const again = { kind: 'element', frameId: 'f1', el: inSource } as never;

    it('previews going back to the value from before it as a real change, and records it from the source', () => {
      const { work, send, latest } = verifiedSetup();
      applyChange(work, again, FONT, '16px', null);
      for (const id of ['f1', 'f2']) expect(sentTo(send, id)[0]).toMatchObject({ type: 'set-style', value: '16px' });
      expect(latest.current[0].values[changeKey(FONT, null)]).toEqual({ from: '20px', to: '16px' });
    });

    it('takes the preview off when the value goes back to what the source has, and drops the edit', () => {
      const { work, send, latest } = verifiedSetup();
      applyChange(work, again, FONT, '20px', null);
      expect(sentTo(send, 'f1')[0]).toMatchObject({ type: 'set-style', value: null });
      expect(latest.current).toEqual([]);
    });

    it('keeps the first original while the edit is not verified', () => {
      const { work, send, latest } = setup([frame('f1'), frame('f2')], [editOf('a')]);
      work.context = ctx(() => false);
      applyChange(work, again, FONT, '16px', null);
      expect(sentTo(send, 'f1')[0]).toMatchObject({ type: 'set-style', value: null });
      expect(latest.current).toEqual([]);
    });
  });

  it('links the edit to the thread it answers', () => {
    applyChange(two.work, sel, FONT, '20px', null, 't1');
    expect(two.latest.current[0].edit.thread).toBe('t1');
  });

  it('uses the same id as the edit that exists, so a reset reaches every copy', () => {
    const existing = editOf();
    const { work, send } = setup([frame('f1')], [existing]);
    applyChange(work, { kind: 'element', frameId: 'f1', el: el('other-id') } as never, FONT, '24px', null);
    expect(sentTo(send, 'f1')[0]).toMatchObject({ id: existing.elementId });
  });
});

describe('resetElement', () => {
  it('drops the edit and its previews', () => {
    const { work, send, latest } = setup([frame('f1'), frame('f2')], [editOf('a'), editOf('b')]);
    resetElement(work, 'a');
    expect(latest.current.map((t) => t.elementId)).toEqual(['b']);
    expect(sentTo(send, 'f1')).toEqual([expect.objectContaining({ type: 'reset', id: 'a' })]);
    expect(sentTo(send, 'f2')).toEqual([expect.objectContaining({ type: 'reset', id: 'a' })]);
  });
});

describe('resetEverything', () => {
  it('clears each screen and the list', () => {
    const { work, send, latest } = setup([frame('f1'), frame('f2')], [editOf()]);
    resetEverything(work);
    expect(send.mock.calls).toEqual([
      ['f1', { type: 'reset' }],
      ['f2', { type: 'reset' }],
    ]);
    expect(latest.current).toEqual([]);
  });
});

describe('choosePage and reopenPage', () => {
  const frames = [frame('f1'), frame('v', '/', 'f1')];

  it("takes the other versions' previews off, and returns the list as it stands", () => {
    const { work, send, latest } = setup(frames, [editOf('a', ''), editOf('a', 'v')]);
    const list = choosePage(work, 'v', '/');
    expect(list).toBe(latest.current);
    expect(list.find((t) => t.group === '')?.notChosen).toBe(true);
    expect(sentTo(send, 'f1')).toEqual([expect.objectContaining({ type: 'reset' })]);
    expect(sentTo(send, 'v')).toEqual([]);
  });

  it('brings them back, previews included', () => {
    const { work, send, latest } = setup(frames, [editOf('a', ''), editOf('a', 'v')]);
    choosePage(work, 'v', '/');
    send.mockClear();
    reopenPage(work, '/');
    expect(latest.current.some((t) => t.notChosen)).toBe(false);
    expect(sentTo(send, 'f1')).toEqual([expect.objectContaining({ type: 'set-style', value: '20px' })]);
  });
});

describe('proposeChange', () => {
  const variant = frame('v', '/', 'f1');

  it("reads the original through the source's own edit, and previews in the variant", () => {
    const { work, send, latest } = setup([frame('f1'), variant], [editOf('a', '')]);
    const shown = { ...el('a'), styles: { 'font-size': '20px' } } as unknown as ElementSnapshot;
    proposeChange(work, variant, '', shown, FONT, '30px', null);
    const made = latest.current.find((t) => t.group === 'v');
    expect(made?.values[changeKey(FONT, null)]).toEqual({ from: '16px', to: '30px' });
    expect(made?.elementId).toBe('a~v');
    expect(sentTo(send, 'v')).toEqual([expect.objectContaining({ id: 'a~v', value: '30px' })]);
  });
});

describe('proposeChange and the token a value came from', () => {
  it('is the page’s own token, which the source’s edit knows, not the one a preview shows', () => {
    const variant = frame('v', '/', 'f1');
    const fill: StyleProp = 'background-color';
    const source = recordChange(
      [],
      el('a'),
      fill,
      same('#1f6feb', 'var(--danger)'),
      { from: '#1f6feb', to: 'var(--danger)', token: '--danger', fromToken: '--brand' },
      ctx(),
      null,
      'f1',
      '',
    );
    const { work, latest } = setup([frame('f1'), variant], source);
    // The source shows its preview, so its snapshot names the preview's token.
    const shown = {
      ...el('a'),
      styles: { [fill]: '#d12f2f' },
      tokens: { [fill]: '--danger' },
    } as unknown as ElementSnapshot;
    proposeChange(work, variant, '', shown, fill, '#000000', null);
    const made = latest.current.find((t) => t.group === 'v');
    expect(made?.edit.changes[0]).toMatchObject({ from: '#1f6feb', to: '#000000', fromToken: '--brand' });
  });
});

describe('forkInto', () => {
  it("copies what the source shows into the variant, less what's in source", () => {
    const shown = editOf('a');
    const done = editOf('b');
    const variant = frame('v', '/', 'f1');
    const { work, latest } = setup([frame('f1'), variant], [shown, done]);
    forkInto(work, frame('f1'), variant, (t) => t === done);
    const copies = latest.current.filter((t) => t.group === 'v');
    expect(copies).toHaveLength(1);
    expect(copies[0].elementId).toContain('a');
  });
});

describe('restoreList', () => {
  it('drops the previews of what differs and shows the ones it brings back', () => {
    const stays = editOf('a');
    const goes = editOf('b');
    const comes = editOf('c');
    const { work, send, latest } = setup([frame('f1')], [stays, goes]);
    restoreList(work, [stays, comes]);
    expect(latest.current).toEqual([stays, comes]);
    const told = sentTo(send, 'f1');
    expect(told.filter((m) => m.type === 'reset').map((m) => m.id)).toEqual(['b']);
    expect(told.filter((m) => m.type === 'set-style').map((m) => m.id)).toEqual(['c']);
  });

  it("doesn't preview a version that wasn't chosen", () => {
    const { work, send } = setup([frame('f1')], []);
    restoreList(work, [{ ...editOf('a'), notChosen: true }]);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('replayIn', () => {
  it("shows a page's edits in its group, less those it's told to skip", () => {
    const here = editOf('a');
    const skipped = editOf('b');
    const elsewhere = editOf('c', '', '20px', '/other');
    const inVariant = editOf('d', 'v');
    const { work, send } = setup([frame('f1'), frame('v', '/', 'f1')], [here, skipped, elsewhere, inVariant]);
    replayIn(work, 'f1', '/', (t) => t === skipped);
    expect(sentTo(send, 'f1').map((m) => m.id)).toEqual(['a']);
    expect(sentTo(send, 'v')).toEqual([]);
  });
});

describe('changesInScope', () => {
  it('gives the changes at that width only', () => {
    const tablet = { breakpoint: 'Tablet', media: '(min-width: 768px)' };
    const element = el('a');
    const pair = same('16px', '20px');
    const wide = recordChange([], element, FONT, pair, pair, ctx());
    const both = recordChange(wide, element, 'margin-top', same('0px', '4px'), same('0px', '4px'), ctx(), tablet);
    const { work } = setup([frame('f1')], both);
    const sel = { kind: 'element', frameId: 'f1', el: element } as never;
    expect(changesInScope(work, sel, null).map((c) => c.prop)).toEqual(['font-size']);
    expect(changesInScope(work, sel, tablet).map((c) => c.prop)).toEqual(['margin-top']);
    expect(changesInScope(setup([frame('f1')]).work, sel, null)).toEqual([]);
  });
});

describe('a change to one instance under another’s change to every one', () => {
  const PLACE = 'src/Button.tsx:5:5';
  const button = { name: 'Button', file: 'src/Button.tsx', line: 3 };
  const inst = (id: string, page: string, more: object = {}) =>
    ({ ...el(id, page), selector: `.${id}`, source: PLACE, ...more }) as ElementSnapshot;
  const setUp = () => {
    const made = setup([frame('f1'), frame('f2', '/orders')]);
    const of = (reach: 'every' | 'one') => {
      made.work.context = { ...ctx(), reachOf: () => ({ ...button, reach }) };
    };
    of('every');
    applyChange(made.work, { kind: 'element', frameId: 'f1', el: inst('a', '/') } as never, FONT, '20px', null);
    of('one');
    made.send.mockClear();
    return made;
  };
  // The page shows the other's preview, and says what is under it.
  const z = inst('z', '/orders', { styles: { 'font-size': '20px' }, under: { 'font-size': '16px' } });
  const sel = { kind: 'element', frameId: 'f2', el: z } as never;

  it('starts from the page’s own value, not the preview', () => {
    const { work, latest } = setUp();
    applyChange(work, sel, FONT, '30px', null);
    expect(latest.current[1].edit.changes).toMatchObject([{ from: '16px', to: '30px' }]);
  });

  it('previews going back to that value, and keeps it as a change', () => {
    const { work, latest, send } = setUp();
    applyChange(work, sel, FONT, '30px', null);
    applyChange(work, sel, FONT, '16px', null);
    expect(sentTo(send, 'f2').at(-1)).toMatchObject({ type: 'set-style', value: '16px' });
    expect(latest.current[1].edit.changes).toMatchObject([{ from: '16px', to: '16px' }]);
  });

  it('is not said to be changed by it', () => {
    const { work } = setUp();
    expect(changesInScope(work, sel, null)).toEqual([]);
  });
});
