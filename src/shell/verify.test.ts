import { describe, expect, it } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import type { FrameModel } from './board.ts';
import { formatEditId, recordChange, type TrackedEdit } from './edits.ts';
import { differences, plan, sameValue } from './verify.ts';
import { DEVICES } from './viewport.ts';

const el = { id: 'x', selector: '.h', classes: 'py-3', text: 'Hi', html: '', page: '/orders' } as ElementSnapshot;
const ctx = { framework: 'react' as const, css: 'tailwind' as const, idFor: () => formatEditId(1, 'tst0') };
const tablet = DEVICES.find((d) => d.name === 'Tablet') ?? DEVICES[0];
const frame = (id: string, path: string, device: string): FrameModel => ({ id, path, device, x: 0, y: 0 });

function editWith(scoped: boolean): TrackedEdit {
  let list: TrackedEdit[] = recordChange(
    [],
    el,
    'padding-top',
    { from: '12px', to: '16px' },
    { from: 'py-3', to: 'pt-4' },
    ctx,
  );
  if (scoped) {
    list = recordChange(
      list,
      el,
      'padding-top',
      { from: '12px', to: '24px' },
      { from: 'py-3', to: 'md:max-xl:pt-6' },
      ctx,
      { breakpoint: 'Tablet', media: tablet.media },
    );
  }
  return list[0];
}

describe('plan', () => {
  const frames = [frame('a', '/orders', 'Laptop'), frame('b', '/orders#x', 'Tablet'), frame('c', '/', 'Laptop')];
  const all = { a: true, b: true, c: true };

  it('checks every connected screen on the page', () => {
    expect(plan(editWith(false), frames, all)).toEqual([
      { frameId: 'a', expected: { 'padding-top': '16px' } },
      { frameId: 'b', expected: { 'padding-top': '16px' } },
    ]);
  });

  it('checks a breakpoint change only at that device, where it wins over the all-widths one', () => {
    expect(plan(editWith(true), frames, all)).toEqual([
      { frameId: 'a', expected: { 'padding-top': '16px' } },
      { frameId: 'b', expected: { 'padding-top': '24px' } },
    ]);
  });

  it('waits when the page, or the device a change needs, is not on screen', () => {
    expect(plan(editWith(false), [frame('c', '/', 'Laptop')], { c: true })).toBeNull();
    expect(plan(editWith(true), [frame('a', '/orders', 'Laptop')], { a: true })).toBeNull();
    expect(plan(editWith(false), frames, { c: true })).toBeNull();
  });
});

describe('comparing', () => {
  it('allows half a pixel on lengths and nothing elsewhere', () => {
    expect(sameValue('16px', '16.4px')).toBe(true);
    expect(sameValue('16px', '17px')).toBe(false);
    expect(sameValue('600', '600')).toBe(true);
    expect(sameValue('600', '700')).toBe(false);
  });

  it('describes each difference for the failure reason', () => {
    expect(
      differences({ 'padding-top': '16px', 'font-weight': '600' }, { 'padding-top': '12px', 'font-weight': '600' }),
    ).toEqual(['padding-top: wanted 16px, got 12px']);
    expect(differences({ gap: '8px' }, {})).toEqual(['gap: wanted 8px, got nothing']);
  });
});
