// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { expect, it, vi } from 'vitest';
import { NewTokenContext } from './newTokenContext.ts';
import { TokenMenu } from './TokenMenu.tsx';
import { render, type } from './testRender.ts';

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

const newTokens = { add: async () => null, home: { rows: [], files: {} }, taken: new Set<string>() };

/** The menu of a field that can make a token, opened where it has a button. */
function making(over: { shown?: string; options?: typeof options; can?: boolean }) {
  const onPick = vi.fn();
  const menu = createElement(TokenMenu, {
    label: 'Fill',
    shown: over.shown ?? '#c96442',
    color: '#c96442',
    options: over.options ?? [],
    onPick,
  });
  const { host } = render(
    createElement(NewTokenContext.Provider, { value: over.can === false ? undefined : newTokens }, menu),
  );
  act(() => host.querySelector<HTMLElement>('.token-pick')?.click());
  return host;
}
const lastRow = (host: HTMLElement) => [...host.querySelectorAll('[role^="menuitem"]')].at(-1)?.textContent;

it('ends with a line and a new token from the colour, even with no tokens', () => {
  for (const list of [[], options]) {
    const host = making({ options: list });
    expect(lastRow(host)).toBe('New token from this colour…');
    expect(host.querySelector('[role="menu"] hr') !== null).toBe(list.length > 0);
  }
});

it('opens the form in the list’s place', () => {
  const host = making({});
  act(() => host.querySelector<HTMLElement>('.token-new-from')?.click());
  expect(host.querySelector('[role="menu"]')).toBeNull();
  expect(host.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('New colour token');
});

it('offers no new token for no colour, mixed colours or a saved page', () => {
  for (const over of [{ shown: 'None' }, { shown: 'Mixed' }, { can: false }]) {
    expect(making(over).querySelector('.token-pick')).toBeNull();
    const host = making({ ...over, options });
    expect(host.querySelector('.token-new-from')).toBeNull();
  }
});

it('gives a new token to what Add was pressed for, though the field is another’s by the answer', async () => {
  let answer = () => {};
  const add = async (_name: string, _value: string, then?: () => void) => {
    await new Promise<void>((done) => {
      answer = done;
    });
    then?.();
    return null;
  };
  const [first, later] = [vi.fn(), vi.fn()];
  const field = (onPick: (name: string) => void) =>
    createElement(
      NewTokenContext.Provider,
      { value: { ...newTokens, add } },
      createElement(TokenMenu, { label: 'Fill', shown: '#c96442', color: '#c96442', options: [], onPick }),
    );
  const view = render(field(first));
  const click = (selector: string) => act(async () => view.host.querySelector<HTMLElement>(selector)?.click());
  await click('.token-pick');
  await click('.token-new-from');
  type(view.host.querySelector('.new-token-name input') as HTMLInputElement, 'clay');
  await click('.new-token-add');
  view.rerender(field(later));
  await act(async () => answer());
  expect(first).toHaveBeenCalledExactlyOnceWith('--clay');
  expect(later).not.toHaveBeenCalled();
});

it('lists a field’s raw colours last, open, and says what a pointing one points at', () => {
  const list = [
    { name: '--surface', value: '#ffffff', pointsAt: '--surface-0' },
    { name: '--surface-0', value: '#ffffff', usedBy: ['--surface'] },
    { name: '--brand', value: '#1f6feb' },
  ];
  const host = open({ options: list, sets: 'background-color' });
  expect(headings(host)).toEqual(['Background colours', 'Other colours', 'Used by other tokens']);
  expect(names(host)).toEqual(['--surface', '--brand', '--surface-0']);
  const row = host.querySelector<HTMLElement>('[role="menuitemradio"]');
  expect(row?.querySelector('.token-part')?.textContent).toBe('→ --surface-0');
  expect(row?.title).toBe('--surface: #ffffff, → --surface-0');
});

it('has no heading for other colours where there are none', () => {
  const list = [
    { name: '--surface', value: '#fff', pointsAt: '--surface-0' },
    { name: '--surface-0', value: '#fff', usedBy: ['--surface'] },
  ];
  expect(headings(open({ options: list, sets: 'background-color' }))).toEqual([
    'Background colours',
    'Used by other tokens',
  ]);
});
