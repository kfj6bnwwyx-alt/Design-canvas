// @vitest-environment happy-dom
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { render } from './testRender.ts';

const Bomb = ({ thrown }: { thrown?: unknown }) => {
  if (thrown) throw thrown;
  return createElement('p', null, 'all well');
};

describe('ErrorBoundary', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows what it wraps while nothing goes wrong', () => {
    const { host, unmount } = render(createElement(ErrorBoundary, null, createElement(Bomb)));
    expect(host.textContent).toBe('all well');
    unmount();
  });

  it('says what happened instead of going blank, and offers a reload', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onReload = vi.fn();
    const { host, unmount } = render(
      createElement(ErrorBoundary, { onReload }, createElement(Bomb, { thrown: new Error('no such element') })),
    );
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(host.textContent).toContain('no such element');
    host.querySelector('button')?.click();
    expect(onReload).toHaveBeenCalledOnce();
    unmount();
  });

  it('copes with something thrown that is not an Error', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { host, unmount } = render(
      createElement(ErrorBoundary, null, createElement(Bomb, { thrown: 'just a string' })),
    );
    expect(host.textContent).toContain('just a string');
    unmount();
  });
});
