// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { renderHook } from './testRender.ts';
import type { TokenRow } from './tokenRows.ts';
import { useTokenChoices } from './useTokenChoices.ts';

const row = (name: string): TokenRow => ({ name, value: '4px', original: '4px', group: 'sizes', edited: false });
const rows = ['--own', '--font', '--other'].map(row);
const el = { id: 'e1', tokens: { 'border-radius': '--own' }, fontToken: '--font' } as unknown as ElementSnapshot;

describe('useTokenChoices', () => {
  const tokens = { rows, declaredOn: () => false, readAgain: vi.fn() };

  it('never marks a token the element itself uses', () => {
    const hook = renderHook(() => useTokenChoices(tokens, 'f1', el));
    expect(hook.result.current.sizes.map((c) => [c.name, !!c.elsewhere])).toEqual([
      ['--own', false],
      ['--font', false],
      ['--other', true],
    ]);
    hook.unmount();
  });

  it('has the element’s screen read again as it is selected, once for each', () => {
    const readAgain = vi.fn();
    let selected = el;
    const hook = renderHook(() => useTokenChoices({ ...tokens, readAgain }, 'f1', selected));
    hook.rerender();
    expect(readAgain.mock.calls).toEqual([['f1']]);
    selected = { ...el, id: 'e2' };
    hook.rerender();
    expect(readAgain.mock.calls).toEqual([['f1'], ['f1']]);
    hook.unmount();
  });
});
