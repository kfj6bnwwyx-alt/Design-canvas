// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PartBoundary, reportCaught } from './PartBoundary.tsx';
import { render } from './testRender.ts';

let broken = false;
const Part = () => {
  if (broken) throw new Error('no such element');
  return createElement('p', null, 'all well');
};

type Extra = Partial<{ resetKey: unknown; onReload: () => void; onClose: () => void }>;
const part = (extra: Extra = {}) => createElement(PartBoundary, { name: 'Controls', ...extra }, createElement(Part));
const click = (host: HTMLElement, text: string) => {
  const button = [...host.querySelectorAll('button')].find((b) => b.textContent === text);
  if (!button) throw new Error(`no ${text} button`);
  act(() => button.click());
};

describe('PartBoundary', () => {
  beforeEach(() => {
    broken = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('says which part stopped working, and draws it again on Try again', () => {
    const { host, unmount } = render(part());
    expect(host.querySelector('[role="alert"] p')?.textContent).toBe('Controls stopped working.');
    broken = false;
    click(host, 'Try again');
    expect(host.textContent).toBe('all well');
    unmount();
  });

  it('draws it again when its resetKey changes, and not before', () => {
    const { host, rerender, unmount } = render(part({ resetKey: 'a' }));
    broken = false;
    rerender(part({ resetKey: 'a' }));
    expect(host.textContent).toContain('stopped working');
    rerender(part({ resetKey: 'b' }));
    expect(host.textContent).toBe('all well');
    unmount();
  });

  it('offers a reload once it has failed three times within ten seconds', () => {
    vi.useFakeTimers();
    const onReload = vi.fn();
    const { host, unmount } = render(part({ onReload }));
    vi.advanceTimersByTime(4000);
    click(host, 'Try again');
    vi.advanceTimersByTime(4000);
    click(host, 'Try again');
    expect(host.textContent).not.toContain('Try again');
    click(host, 'Reload the canvas');
    expect(onReload).toHaveBeenCalledOnce();
    unmount();
  });

  it('keeps offering Try again when the failures are further apart', () => {
    vi.useFakeTimers();
    const { host, unmount } = render(part());
    for (let i = 0; i < 4; i++) {
      vi.advanceTimersByTime(6000);
      click(host, 'Try again');
    }
    expect(host.textContent).toContain('Try again');
    unmount();
  });

  it('closes what can be closed', () => {
    const onClose = vi.fn();
    const { host, unmount } = render(part({ onClose }));
    click(host, 'Close');
    expect(onClose).toHaveBeenCalledOnce();
    unmount();
  });

  it('leaves the focus somewhere that ⌫ deletes nothing when Try again goes with it', () => {
    const stage = document.createElement('div');
    stage.className = 'stage-wrap';
    document.body.append(stage);
    const root = createRoot(stage, { onCaughtError: reportCaught });
    act(() => root.render(part()));
    broken = false;
    stage.querySelector('button')?.focus();
    click(stage, 'Try again');
    expect(document.activeElement).toBe(stage);
    act(() => root.unmount());
    stage.remove();
  });

  const drawn = (node: ReactNode) => {
    const host = document.createElement('div');
    const root = createRoot(host, { onCaughtError: reportCaught });
    act(() => root.render(node));
    act(() => root.unmount());
  };

  it('writes the error to the console once, with the part’s name', () => {
    const logged = vi.mocked(console.error);
    drawn(part());
    expect(logged).toHaveBeenCalledOnce();
    expect(String(logged.mock.calls[0]?.[0])).toContain('Controls');
    expect(logged.mock.calls[0]?.[1]).toMatchObject({ message: 'no such element' });
  });

  it('leaves the errors of other boundaries written as before', () => {
    const logged = vi.mocked(console.error);
    const error = new Error('x');
    reportCaught(error, {});
    expect(logged).toHaveBeenCalledExactlyOnceWith(error);
  });
});
