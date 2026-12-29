// @vitest-environment happy-dom
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TokensPanel } from './TokensPanel.tsx';
import { render } from './testRender.ts';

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
