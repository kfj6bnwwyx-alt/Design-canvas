// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TokenColor } from './TokenFields.tsx';
import { render } from './testRender.ts';
import type { TokenRow } from './tokenRows.ts';

const views: { unmount: () => void }[] = [];
afterEach(() => {
  for (const view of views.splice(0)) view.unmount();
});

/** The format the picker of a colour token opens in. */
function opensIn(value: string, look?: string) {
  const row: TokenRow = { name: '--accent', value, original: value, group: 'colors', edited: false, look };
  const view = render(createElement(TokenColor, { row, onChange: vi.fn() }));
  views.push(view);
  act(() => view.host.querySelector('button')?.click());
  return view.host.querySelector('select')?.value;
}

describe('a colour token’s picker', () => {
  it('opens in the format the value is written in', () => {
    expect(opensIn('oklch(0.6 0.15 250)')).toBe('oklch');
    expect(opensIn('hsl(10 50% 50%)')).toBe('hsl');
  });

  it('goes by the browser’s colour where the value is none by itself, and takes a name for hex', () => {
    expect(opensIn('color-mix(in oklab, red 50%, blue)', 'oklab(0.54 0.096 -0.093)')).toBe('oklch');
    expect(opensIn('rebeccapurple', 'rgb(102, 51, 153)')).toBe('hex');
  });
});
