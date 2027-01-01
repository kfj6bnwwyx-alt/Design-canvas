// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TokensPanel } from './TokensPanel.tsx';
import { render, type } from './testRender.ts';

const NEW = { add: async () => null, home: { rows: [], files: {} }, taken: new Set<string>() };

function setup(onScreen: boolean) {
  const stop = vi.fn();
  const follow = vi.fn(() => stop);
  const refresh = vi.fn();
  const panel = (shown: boolean) =>
    createElement(TokensPanel, {
      rows: [],
      omitted: 0,
      unreadable: [],
      parts: { list: [], omitted: 0 } as never,
      loaded: true,
      refresh,
      set: () => null,
      reset: () => {},
      follow,
      fileValues: [],
      onScreen: shown,
      ...NEW,
    });
  const view = render(panel(onScreen));
  return { follow, stop, refresh, show: (shown: boolean) => view.rerender(panel(shown)), unmount: view.unmount };
}

describe('following the page’s tokens', () => {
  it('goes on only while the panel is on screen, reading again what it missed', () => {
    const t = setup(true);
    expect(t.follow).toHaveBeenCalledOnce();
    expect(t.refresh).not.toHaveBeenCalled();
    t.show(false);
    expect(t.stop).toHaveBeenCalledOnce();
    t.show(true);
    expect(t.follow).toHaveBeenCalledTimes(2);
    expect(t.refresh).toHaveBeenCalledOnce();
    t.unmount();
    expect(t.stop).toHaveBeenCalledTimes(2);
  });

  it('does not begin in a closed panel', () => {
    const t = setup(false);
    expect(t.follow).not.toHaveBeenCalled();
    t.unmount();
  });
});

describe('new colour tokens in the list', () => {
  const clay = { name: '--clay', value: '#c96442', original: '', group: 'colors', edited: true, added: true, uses: 2 };

  function panel(over: Record<string, unknown> = {}) {
    const reset = vi.fn();
    const view = render(
      createElement(TokensPanel, {
        rows: [],
        omitted: 0,
        unreadable: [],
        parts: { list: [], omitted: 0 } as never,
        loaded: true,
        refresh: () => {},
        set: () => null,
        reset,
        follow: () => () => {},
        fileValues: [],
        onScreen: true,
        ...NEW,
        ...over,
      }),
    );
    const at = (selector: string) => view.host.querySelector<HTMLElement>(selector);
    return { ...view, at, reset };
  }

  it('has a + beside Colours, which opens the form, also with no colour token', () => {
    const t = panel();
    const plus = t.at('button[aria-label="New colour token"]');
    expect(t.host.querySelector('.tokens-group')?.textContent).toBe('Colours');
    act(() => plus?.click());
    expect(t.at('[role="dialog"]')).not.toBeNull();
    t.unmount();
  });

  it('has none before the page has been read', () => {
    const t = panel({ loaded: false });
    expect(t.at('button[aria-label="New colour token"]')).toBeNull();
    t.unmount();
  });

  it('tags an added token New and removes it, saying what goes with it', () => {
    const t = panel({ rows: [clay] });
    expect(t.at('.token-new')?.textContent).toBe('New');
    const remove = t.at('button[aria-label="Remove --clay"]');
    expect(remove?.textContent).toBe('Remove');
    expect(remove?.title).toBe('Remove, and put back the 2 fields that use it');
    expect(t.at('button[aria-label="Reset --clay"]')).toBeNull();
    act(() => remove?.click());
    expect(t.reset).toHaveBeenCalledWith('--clay');
    t.unmount();
  });

  it('counts the tokens that point at an added one among what Remove takes', () => {
    const t = panel({ rows: [{ ...clay, uses: 1, pointedBy: 2 }] });
    expect(t.at('button[aria-label="Remove --clay"]')?.title).toBe(
      'Remove, and put back the field and the 2 tokens that use it',
    );
    t.unmount();
  });

  it('keeps the heading and the open form while a search matches no colour', () => {
    const space = { name: '--space', value: '4px', original: '4px', group: 'sizes', edited: false };
    const t = panel({ rows: [clay, space] });
    act(() => t.at('button[aria-label="New colour token"]')?.click());
    type(t.at('.tokens-search') as HTMLInputElement, 'space');
    expect(t.at('[role="dialog"]')).not.toBeNull();
    t.unmount();
  });

  it('has neither once it is in the project', () => {
    const t = panel({ rows: [{ ...clay, added: undefined, uses: undefined }] });
    expect(t.at('.token-new')).toBeNull();
    expect(t.at('button[aria-label="Remove --clay"]')).toBeNull();
    expect((t.at('button[aria-label="Reset --clay"]') as HTMLButtonElement).disabled).toBe(true);
    t.unmount();
  });

  it('says Added, not that nothing changed, of one added and verified', () => {
    const t = panel({ rows: [{ ...clay, added: undefined, uses: undefined }] });
    expect(t.at('button[aria-label="Reset --clay"]')?.title).toBe('Added');
    t.unmount();
  });
});

describe('layers in the list', () => {
  const row = (name: string, over: Record<string, unknown> = {}) => ({
    name,
    value: '#cd6f49',
    original: '#cd6f49',
    group: 'colors',
    edited: false,
    ...over,
  });
  const rows = [row('--action', { pointsAt: '--clay' }), row('--clay', { usedBy: ['--action', '--link', '--ring'] })];

  function panel() {
    const view = render(
      createElement(TokensPanel, {
        rows: rows as never,
        omitted: 0,
        unreadable: [],
        parts: { list: [], omitted: 0 } as never,
        loaded: true,
        refresh: () => {},
        set: () => null,
        reset: () => {},
        follow: () => () => {},
        fileValues: [],
        onScreen: true,
        ...NEW,
      }),
    );
    const texts = (selector: string) => [...view.host.querySelectorAll(selector)].map((n) => n.textContent);
    return { ...view, texts };
  }

  it('lists the raw values last under their own heading, saying who uses each', () => {
    const t = panel();
    expect(t.texts('.tokens-raw')).toEqual(['Used by other tokens']);
    expect(t.texts('li[data-token] > .token-name')).toEqual(['--action', '--clay']);
    const users = t.host.querySelector<HTMLElement>('li[data-token="--clay"] .token-users');
    expect(users?.textContent).toBe('Used by 3');
    expect(users?.title).toBe('--action, --link, --ring');
    t.unmount();
  });

  it('has no empty heading under a search', () => {
    const t = panel();
    const search = t.host.querySelector('.tokens-search') as HTMLInputElement;
    type(search, 'action');
    expect(t.texts('.tokens-raw')).toEqual([]);
    type(search, 'clay');
    expect(t.texts('.tokens-raw')).toEqual(['Used by other tokens']);
    expect(t.host.querySelectorAll('.token-list')).toHaveLength(1);
    t.unmount();
  });
});
