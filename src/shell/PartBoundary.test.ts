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

  it('leaves the errors of other boundaries written with where they were', () => {
    const logged = vi.mocked(console.error);
    const error = new Error('x');
    reportCaught(error, { componentStack: '\n    at Bomb' });
    expect(logged).toHaveBeenCalledExactlyOnceWith(error, '\n    at Bomb');
  });
});

/** A field, and a fault that comes when the flag is set and it's drawn again. */
const Field = ({ version }: { version: number }) => {
  if (broken) throw new Error(`no field ${version}`);
  return createElement('input', { 'aria-label': 'Width' });
};

/** The keys the board would hear: its listener is on the window. */
function boardHears(target: Element | null, key: string): boolean {
  let heard = false;
  const hear = () => {
    heard = true;
  };
  window.addEventListener('keydown', hear);
  act(() => {
    (target ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
  window.removeEventListener('keydown', hear);
  return heard;
}

describe('the focus, when a part fails or is drawn again', () => {
  const field = (version: number, extra: Extra = {}) =>
    createElement(PartBoundary, { name: 'Controls', ...extra }, createElement(Field, { version }));
  beforeEach(() => {
    broken = false;
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('rests on what says so where the focus was in the part, and ⌫ and letters stay off the board', () => {
    const { host, rerender, unmount } = render(field(0));
    host.querySelector('input')?.focus();
    broken = true;
    rerender(field(1));
    const words = host.querySelector('.part-crash');
    expect(document.activeElement).toBe(words);
    for (const key of ['Backspace', 'Delete', 'r', 'Enter'])
      expect(boardHears(document.activeElement, key)).toBe(false);
    unmount();
  });

  it('keeps what deletes off the board from its buttons too', () => {
    broken = true;
    const { host, unmount } = render(field(0));
    const button = host.querySelector('button');
    button?.focus();
    expect(boardHears(button, 'Backspace')).toBe(false);
    unmount();
  });

  it('leaves the focus where it was when it was elsewhere', () => {
    const other = document.createElement('input');
    document.body.append(other);
    const { rerender, unmount } = render(field(0));
    other.focus();
    broken = true;
    rerender(field(1));
    expect(document.activeElement).toBe(other);
    unmount();
    other.remove();
  });

  it('rests on the panel when a new resetKey takes away a focused Try again', () => {
    const panel = document.createElement('div');
    panel.className = 'claude-side';
    document.body.append(panel);
    const root = createRoot(panel, { onCaughtError: reportCaught });
    broken = true;
    act(() => root.render(field(0, { resetKey: 'a' })));
    panel.querySelector('button')?.focus();
    broken = false;
    act(() => root.render(field(1, { resetKey: 'b' })));
    expect(document.activeElement).toBe(panel);
    expect(boardHears(panel, 'Backspace')).toBe(false);
    act(() => root.unmount());
    panel.remove();
  });
});

describe('a part that keeps failing', () => {
  beforeEach(() => {
    broken = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('stops drawing itself again once it offers a reload', () => {
    const { host, rerender, unmount } = render(part({ resetKey: 0 }));
    rerender(part({ resetKey: 1 }));
    rerender(part({ resetKey: 2 }));
    expect(host.textContent).toContain('Reload the canvas');
    broken = false;
    rerender(part({ resetKey: 3 }));
    expect(host.textContent).toContain('Reload the canvas');
    unmount();
  });

  it('writes one fault once, however often it is met', () => {
    const logged = vi.mocked(console.error);
    const host = document.createElement('div');
    const root = createRoot(host, { onCaughtError: reportCaught });
    for (let i = 0; i < 3; i++) act(() => root.render(part({ resetKey: i })));
    expect(logged).toHaveBeenCalledOnce();
    act(() => root.unmount());
  });
});

describe('a retry that fails again', () => {
  const field = (version: number) =>
    createElement(PartBoundary, { name: 'Controls', resetKey: version }, createElement(Field, { version }));
  let panel: HTMLElement;
  let root: ReturnType<typeof createRoot>;
  beforeEach(() => {
    broken = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    panel = document.createElement('div');
    panel.className = 'claude-side';
    document.body.append(panel);
    root = createRoot(panel, { onCaughtError: reportCaught });
    act(() => root.render(field(0)));
  });
  afterEach(() => {
    act(() => root.unmount());
    panel.remove();
    vi.restoreAllMocks();
  });

  const expectHeld = () => {
    expect(document.activeElement).not.toBe(document.body);
    for (const key of ['Backspace', 'Delete']) expect(boardHears(document.activeElement, key)).toBe(false);
  };

  it('by Try again, keeps the focus off the body', () => {
    const button = panel.querySelector('button');
    button?.focus();
    act(() => button?.click());
    expect(panel.textContent).toContain('Controls stopped working.');
    expectHeld();
  });

  it('by a new resetKey, with the focus on what says so, keeps it off the body', () => {
    panel.querySelector('.part-crash')?.setAttribute('tabindex', '-1');
    panel.querySelector<HTMLElement>('.part-crash')?.focus();
    expect(document.activeElement).toBe(panel.querySelector('.part-crash'));
    act(() => root.render(field(1)));
    expect(panel.textContent).toContain('Controls stopped working.');
    expectHeld();
  });
});
