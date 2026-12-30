// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from './testRender.ts';
import { type ClaudeRunsApi, useClaude } from './useClaude.ts';

let done = () => {};
afterEach(() => {
  done();
  vi.unstubAllGlobals();
});

const is = { runs: null as unknown as ClaudeRunsApi };
function Host() {
  is.runs = useClaude({ onApproval: () => {}, onFinished: () => {} });
  return null;
}

/** The events stream, which says nothing here. */
class NoEvents {
  addEventListener() {}
  removeEventListener() {}
  close() {}
}

describe('useClaude', () => {
  it('tells an error said a second time from the first, in the same words', async () => {
    vi.stubGlobal('EventSource', NoEvents);
    vi.stubGlobal('fetch', async () => new Response('{"error":"no"}', { status: 409 }));
    done = render(createElement(Host)).unmount;
    await act(async () => void (await is.runs.stop()));
    const first = is.runs.errorSaid;
    expect(is.runs.error).toBe('no');
    await act(async () => void (await is.runs.stop()));
    expect(is.runs.error).toBe('no');
    expect(is.runs.errorSaid).not.toBe(first);
  });
});
