// @vitest-environment happy-dom
import { act, createElement, StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CopyName } from './CopyName.tsx';
import { type CopyAsk, copyNameAsked, newAsk, takeAsk } from './copyAsk.ts';
import { render } from './testRender.ts';

const writeText = vi.fn(async () => {});
Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
afterEach(() => writeText.mockClear());

const nameButton = (signal: CopyAsk | null, key = 'a') =>
  createElement(StrictMode, null, createElement(CopyName, { key, name: 'Home · / · Laptop', signal }));
const settled = () => act(async () => {});

describe('a name asked to be copied', () => {
  it('is taken once', () => {
    const ask = newAsk();
    expect(takeAsk(ask)).toBe(true);
    expect(takeAsk(ask)).toBe(false);
    expect(takeAsk(null)).toBe(false);
  });

  it('is copied by a name that mounts with it, and never by one that mounts later', async () => {
    const ask = newAsk();
    const view = render(nameButton(ask));
    await settled();
    expect(writeText).toHaveBeenCalledExactlyOnceWith('Home · / · Laptop');
    view.rerender(nameButton(ask, 'b'));
    await settled();
    expect(writeText).toHaveBeenCalledOnce();
    view.unmount();
  });

  it('is copied by the name already there', async () => {
    const view = render(nameButton(null));
    await settled();
    expect(writeText).not.toHaveBeenCalled();
    view.rerender(nameButton(newAsk()));
    await settled();
    expect(writeText).toHaveBeenCalledOnce();
    view.unmount();
  });
});

describe('copyNameAsked', () => {
  const names = [{ kind: 'screen' as const, frameId: 'f', name: 'Home · / · Laptop' }];
  const asked = (over: Partial<Parameters<typeof copyNameAsked>[0]>) => {
    const does = { ask: vi.fn(), failed: vi.fn() };
    const selection = { kind: 'frame' as const, id: 'f' };
    copyNameAsked({ selection, names: names as never, frames: [], hidden: false, ...does, ...over });
    return does;
  };

  it('asks the name in the panel, for a screen or an element only', () => {
    expect(asked({}).ask).toHaveBeenCalledOnce();
    expect(asked({ selection: { kind: 'note', id: 'n' } }).ask).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies it itself with the interface hidden, asking nothing of the panels', async () => {
    const does = asked({ hidden: true });
    await settled();
    expect(writeText).toHaveBeenCalledExactlyOnceWith('Home · / · Laptop');
    expect(does.ask).not.toHaveBeenCalled();
    expect(does.failed).not.toHaveBeenCalled();
  });

  it('says so where the clipboard refuses', async () => {
    writeText.mockRejectedValueOnce(new Error('no'));
    const does = asked({ hidden: true });
    await settled();
    expect(does.failed).toHaveBeenCalledOnce();
  });
});
