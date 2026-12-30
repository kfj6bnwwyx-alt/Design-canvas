import { describe, expect, it, vi } from 'vitest';
import type { FrameModel } from './board.ts';
import type { TrackedEdit } from './edits.ts';
import { Baselines, lookAtOthers, type OthersDeps } from './otherChecks.ts';
import type { Instance } from './otherInstances.ts';
import type { MeasureAt } from './otherReads.ts';

const frame = (id: string, path: string, variant?: object) =>
  ({ id, path, device: 'Desktop', x: 0, y: 0, ...(variant && { variant }) }) as unknown as FrameModel;
const frames = [frame('a', '/'), frame('o', '/orders'), frame('v', '/', { name: 'A', of: 'a' })];
const edit = (reach: 'every' | 'one') =>
  ({
    group: '',
    edit: {
      id: 'e1',
      element: { page: '/', selector: '.b', text: 'Save', html: '<button class="b">', source: 'src/B.tsx:5:5' },
      componentReach: { name: 'B', file: 'src/B.tsx', line: 3, reach },
      changes: [{ prop: 'gap' }],
    },
    values: { 'gap|': { from: '1px', to: '8px' } },
  }) as unknown as TrackedEdit;
const at = (value: string) => ({ styles: { gap: value }, wanted: { gap: { value: '8px' } } }) as unknown as Instance;

const deps = (
  answers: () => Instance[],
  asked: [string, Omit<MeasureAt, 'type' | 'requestId'>][] = [],
): OthersDeps => ({
  frames,
  connected: { a: true, o: true, v: true },
  ask: async (frameId, msg) => {
    asked.push([frameId, msg]);
    return { type: 'measured-at', requestId: 'o1', instances: answers() };
  },
});

describe('the check of the other instances', () => {
  it('asks every screen of the group, leaving the element out only on its own page', async () => {
    const asked: [string, Omit<MeasureAt, 'type' | 'requestId'>][] = [];
    await lookAtOthers(
      edit('every'),
      [],
      new Baselines(),
      deps(() => [at('8px')], asked),
    );
    expect(asked.map(([id, m]) => [id, m.place, m.tag, !!m.not])).toEqual([
      ['a', 'src/B.tsx:5:5', 'button', true],
      ['o', 'src/B.tsx:5:5', 'button', false],
    ]);
  });

  it('notes those that differ, having given the screens time to take the change', async () => {
    vi.useFakeTimers();
    const said = lookAtOthers(
      edit('every'),
      [],
      new Baselines(),
      deps(() => [at('1px')]),
    );
    await vi.runAllTimersAsync();
    expect(await said).toEqual({ note: '2 of 2 look different, perhaps a variant' });
    vi.useRealTimers();
  });

  it('fails a change to one that another instance took too, going by how they were before', async () => {
    let now = '1px';
    const d = deps(() => [at(now)]);
    const t = edit('one');
    const baselines = new Baselines();
    baselines.note(t, [t], d);
    now = '8px';
    expect(await lookAtOthers(t, [t], baselines, d)).toEqual({
      failed: 'It changed more than this one: 2 other instances changed too.',
    });
    // With nothing read before, nothing is claimed.
    expect(await lookAtOthers(t, [t], new Baselines(), d)).toEqual({});
  });
});
