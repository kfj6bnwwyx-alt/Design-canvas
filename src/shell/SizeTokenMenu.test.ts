// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { expect, it, vi } from 'vitest';
import { SizeTokenList } from './SizeTokenList.tsx';
import { sizeMenuSpot } from './SizeTokenMenu.tsx';
import { render } from './testRender.ts';

const size = (name: string) => ({ name, value: '8px' });

it('counts the rows under Other sizes, so a button near the bottom opens its list above', () => {
  const button = document.createElement('button');
  const bottom = innerHeight - 130;
  button.getBoundingClientRect = () => ({ left: 100, top: bottom - 20, bottom }) as DOMRect;
  // One fits a radius: what shows at first would go below, and the list with the other five opened would not.
  const options = ['--radius-sm', '--a', '--b', '--c', '--d', '--e'].map(size);
  const spot = sizeMenuSpot(button, options, 'border-radius');
  expect(spot.top).toBeUndefined();
  expect(spot.bottom).toBeGreaterThan(130);
});

it('keeps Other sizes open while a search is typed and cleared', () => {
  const options = ['--radius-sm', '--a', '--b', '--c', '--d', '--e', '--f', '--g', '--h'].map(size);
  const { host } = render(
    createElement(SizeTokenList, {
      label: 'Radius',
      prop: 'border-radius',
      options,
      spot: { left: 0, top: 0, maxHeight: 240 },
      pick: vi.fn(),
    }),
  );
  const others = () => host.querySelector<HTMLButtonElement>('.token-others');
  act(() => others()?.click());
  const search = host.querySelector('input') as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  const type = (text: string) =>
    act(() => {
      set?.call(search, text);
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
  type('h');
  expect(others()).toBeNull();
  type('');
  expect(others()?.getAttribute('aria-expanded')).toBe('true');
});
