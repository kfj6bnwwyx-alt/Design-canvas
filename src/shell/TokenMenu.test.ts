// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { expect, it, vi } from 'vitest';
import { TokenMenu } from './TokenMenu.tsx';
import { render } from './testRender.ts';

const options = [
  { name: '--brand', value: '#1f6feb' },
  { name: '--surface', value: '#ffffff' },
  { name: '--color-text', value: '#111111' },
];

/** The list, opened from its button. */
function open(over: { options: typeof options; sets?: string }) {
  const { host } = render(createElement(TokenMenu, { label: 'Fill', shown: 'None', onPick: vi.fn(), ...over }));
  act(() => host.querySelector<HTMLElement>('.token-pick')?.click());
  return host;
}

const textOf = (host: HTMLElement, selector: string) => [...host.querySelectorAll(selector)].map((n) => n.textContent);
const headings = (host: HTMLElement) => textOf(host, '.token-group');
const names = (host: HTMLElement) => textOf(host, '.token-name');

it('puts the colours that fit the field first, with the others open below', () => {
  const host = open({ options, sets: 'background-color' });
  expect(headings(host)).toEqual(['Background colours', 'Other colours']);
  expect(names(host)).toEqual(['--surface', '--brand', '--color-text']);
});

it('is one list, in the order given, for a field with no use', () => {
  const host = open({ options });
  expect(headings(host)).toEqual([]);
  expect(names(host)).toEqual(['--brand', '--surface', '--color-text']);
});
