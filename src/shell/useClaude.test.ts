// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_CLAUDE } from '../shared/claude.ts';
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

const question = { question: 'Which?', choices: [{ label: 'A' }, { label: 'B' }], several: false };
const approval = (id: string, questions?: object[]) => ({
  id,
  turn: 't',
  tool: 'x',
  detail: 'x',
  ...(questions && { questions }),
});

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

  it('says no with no key, and skips a question as this page, which may', async () => {
    const asked = vi.fn(async (url: string, _init?: RequestInit) =>
      Response.json(
        url.endsWith('/claude') ? { ...NO_CLAUDE, approvals: [approval('a1'), approval('q1', [question])] } : {},
      ),
    );
    vi.stubGlobal('EventSource', NoEvents);
    vi.stubGlobal('fetch', asked);
    done = render(createElement(Host)).unmount;
    await act(async () => {});
    expect(is.runs.approvals.map((a) => a.id)).toEqual(['a1', 'q1']);
    await act(async () => void (await is.runs.approve('a1', false)));
    await act(async () => void (await is.runs.approve('q1', false)));
    const posts = asked.mock.calls.filter(([, init]) => init?.method === 'POST').map(([url]) => url);
    expect(posts.filter((url) => !url.endsWith('page-key'))).toEqual([
      '/__canvas/api/claude/refuse',
      '/__canvas/api/claude/approve',
    ]);
  });
});
