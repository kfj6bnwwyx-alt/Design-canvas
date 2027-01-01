// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PageGate } from './PageGate.tsx';
import { render } from './testRender.ts';

const WHY = 'An agent is working, so not yet.';
let answer: () => Response;
const asked = vi.fn();
let done = () => {};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  asked.mockClear();
  vi.stubGlobal('fetch', async (url: string) => {
    asked(url);
    return answer();
  });
});
afterEach(() => {
  done();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function opened() {
  const { host, unmount } = render(createElement(PageGate, null, createElement('p', { id: 'board' })));
  done = unmount;
  await act(() => vi.advanceTimersByTimeAsync(0));
  return { host, board: () => host.querySelector('#board') };
}
const later = () => act(() => vi.advanceTimersByTimeAsync(2000));

it('draws nothing of the canvas for a browser refused a key, says why, and opens by itself once it has one', async () => {
  answer = () => Response.json({ error: WHY }, { status: 403 });
  const { host, board } = await opened();
  expect(board()).toBeNull();
  expect(host.querySelector('[role=status]')?.textContent).toBe(WHY);
  act(() => host.querySelector('button')?.click());
  expect(asked).toHaveBeenLastCalledWith('/__canvas/api/claude/stop');
  answer = () => Response.json({ key: 'k' });
  await later();
  expect(board()).not.toBeNull();
});

it('says when the canvas doesn’t answer, and offers nothing to stop', async () => {
  answer = () => {
    throw new TypeError('Failed to fetch');
  };
  const { host, board } = await opened();
  expect(board()).toBeNull();
  expect(host.textContent).toContain('isn’t answering');
  expect(host.querySelector('button')).toBeNull();
});
