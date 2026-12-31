import { describe, expect, it, vi } from 'vitest';
import type { ShellMessage } from '../shared/protocol.ts';
import type { Inspectors } from '../shell/bridge.ts';
import { editPreviews } from '../shell/editPreviews.ts';
import { editShows } from '../shell/restingNeeds.ts';
import type { FrameModel } from './board.ts';
import type { TrackedEdit } from './edits.ts';

const PLACE = 'src/Button.tsx:5:5';
const frame = (id: string, path: string, variant?: FrameModel['variant']): FrameModel =>
  ({ id, path, device: 'Desktop', x: 0, y: 0, ...(variant && { variant }) }) as FrameModel;
const frames = [frame('a', '/'), frame('o', '/orders'), frame('v', '/', { name: 'A', of: 'a' })];
const tracked = (group: string, reach: 'every' | 'one' | null, more: object = {}) =>
  ({
    frameId: 'a',
    elementId: 'el1',
    group,
    edit: {
      element: { page: '/', selector: '.btn', text: 'Save', html: '<button>', source: PLACE },
      ...(reach && { componentReach: { name: 'B', file: 'src/Button.tsx', line: 3, reach, ...more } }),
      changes: [{ prop: 'gap' }],
    },
    values: { 'gap|': { from: '1px', to: '2px' } },
  }) as unknown as TrackedEdit;

const run = (t: TrackedEdit) => {
  const sent: [string, ShellMessage][] = [];
  const inspectors = { send: vi.fn((id: string, msg: ShellMessage) => sent.push([id, msg])) } as unknown as Inspectors;
  const previews = editPreviews(frames, inspectors);
  previews.restorePreview(t);
  const told = sent.map(([id, m]) => {
    const { alsoAt, elsewhere, beside } = m as Extract<ShellMessage, { type: 'set-style' }>;
    return [id, alsoAt ?? null, !!elsewhere, !!beside];
  });
  return { told, sent, previews };
};

describe('previewing a change to a component', () => {
  it('is told to every screen of the group, those on other pages without the element itself', () => {
    expect(run(tracked('', 'every')).told).toEqual([
      ['a', PLACE, false, false],
      ['o', PLACE, true, false],
    ]);
  });

  it('keeps a variant’s to the variant', () => {
    expect(run(tracked('v', 'every')).told).toEqual([['v', PLACE, false, false]]);
  });

  it('shows the rows of one list together, and only this one otherwise', () => {
    expect(run(tracked('', 'one', { inList: true, end: 9 })).told).toEqual([['a', PLACE, false, true]]);
    // Without the component's lines a row can't be told from another part of its file.
    expect(run(tracked('', 'one', { inList: true })).told).toEqual([['a', null, false, false]]);
    expect(run(tracked('', 'one')).told).toEqual([['a', null, false, false]]);
    expect(run(tracked('', null)).told).toEqual([['a', null, false, false]]);
  });

  it('takes it off screens on other pages by the edit alone, never by looking for the element', () => {
    const { previews, sent } = run(tracked('', 'every'));
    sent.length = 0;
    previews.resetIn(tracked('', 'every'));
    expect(sent.find(([id]) => id === 'o')?.[1]).toEqual({ type: 'reset', id: 'el1' });
    expect(sent.find(([id]) => id === 'a')?.[1]).toMatchObject({ type: 'reset', selector: '.btn' });
  });

  it('wakes no resting screen that said it has none of them', () => {
    const t = tracked('', 'every');
    const sent: string[] = [];
    const inspectors = { send: (id: string) => sent.push(id) } as unknown as Inspectors;
    const none = (f: FrameModel) => f.id === 'o';
    const previews = editPreviews(frames, inspectors, undefined, (_t, f) => none(f));
    previews.restorePreview(t);
    previews.resetIn(t);
    expect(sent).toEqual(['a', 'a']);
  });

  it('keeps every screen of the group live while the change is checked', () => {
    expect(editShows(tracked('', 'every'), frames[1])).toBe(true);
    expect(editShows(tracked('', 'every'), frames[2])).toBe(false);
    expect(editShows(tracked('', 'one'), frames[1])).toBe(false);
  });
});
