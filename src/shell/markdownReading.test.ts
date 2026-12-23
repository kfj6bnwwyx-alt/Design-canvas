// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_CLOCK_LIMIT } from '../../scripts/cpuTime.ts';
import { type MdBlock, parseDocument } from '../shared/markdown.ts';
import { Markdown } from './Markdown.tsx';
import { readInWorker, SHORT, startOf, WORKER_LIMIT } from './markdownReading.ts';
import { render } from './testRender.ts';

vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });
// The clock stands still, so a busy machine never spends the parser's budget.
beforeEach(() => void vi.useFakeTimers({ toFake: ['performance'] }));

/** A worker that answers when the test has it answer. */
class FakeWorker {
  static made: FakeWorker[] = [];
  onmessage: ((e: { data: MdBlock[] }) => void) | null = null;
  onerror: (() => void) | null = null;
  asked = '';
  stopped = false;
  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(text: string) {
    this.asked = text;
  }
  terminate() {
    this.stopped = true;
  }
  answer() {
    act(() => this.onmessage?.({ data: parseDocument(this.asked) }));
  }
}
const last = () => FakeWorker.made.at(-1) as FakeWorker;

afterEach(() => {
  FakeWorker.made = [];
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const long = (word: string) => `# ${word}\n\n${`Some **${word}** text.\n\n`.repeat(1500)}## The end\n`;

describe('showing a document', () => {
  it('parses a short one as it is drawn, with no worker', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { host, rerender } = render(createElement(Markdown, { text: '# One' }));
    expect(host.querySelector('h1')?.textContent).toBe('One');
    rerender(createElement(Markdown, { text: '# Two' }));
    expect(host.querySelector('h1')?.textContent).toBe('Two');
    expect(FakeWorker.made).toHaveLength(0);
  });

  it('shows the start of a long one, then all of it once the worker has read it', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { host, rerender } = render(createElement(Markdown, { text: long('one') }));
    expect(host.querySelector('h1')?.textContent).toBe('one');
    expect(host.querySelector('h2')).toBeNull();
    expect(host.querySelector('.md')?.getAttribute('aria-busy')).toBe('true');
    last().answer();
    expect(host.querySelector('h2')?.textContent).toBe('The end');
    expect(host.querySelector('.md')?.hasAttribute('aria-busy')).toBe(false);
    expect(last().stopped).toBe(true);

    // A new version of it: the old one stays until the new one is read.
    rerender(createElement(Markdown, { text: long('two') }));
    expect(host.querySelector('h1')?.textContent).toBe('one');
    expect(host.querySelector('h2')).not.toBeNull();
    last().answer();
    expect(host.querySelector('h1')?.textContent).toBe('two');
  });

  it('stops the worker when the document is closed', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { unmount } = render(createElement(Markdown, { text: long('one') }));
    unmount();
    expect(last().stopped).toBe(true);
  });

  it('parses a long one itself where a worker can’t start', () => {
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new Error('SecurityError');
        }
      },
    );
    const { host } = render(createElement(Markdown, { text: long('one') }));
    expect(host.querySelector('h2')?.textContent).toBe('The end');
  });
});

describe('reading in a worker', () => {
  const read = (text: string) => {
    const done = vi.fn<(blocks: MdBlock[]) => void>();
    const stop = readInWorker(text, done, () => new FakeWorker() as unknown as Worker);
    return { done, stop };
  };

  it('is done by the page when the worker fails, and heard once', () => {
    const { done } = read('# T');
    last().onerror?.();
    last().answer();
    expect(done.mock.calls).toEqual([[parseDocument('# T')]]);
  });

  it('is done by the page when the worker takes too long', () => {
    vi.useFakeTimers();
    const { done } = read('# T');
    vi.advanceTimersByTime(WORKER_LIMIT);
    expect(done).toHaveBeenCalledTimes(1);
    expect(last().stopped).toBe(true);
  });

  it('is not heard once it is stopped', () => {
    const { done, stop } = read('# T');
    stop();
    last().answer();
    expect(done).not.toHaveBeenCalled();
  });

  it('starts with whole blocks', () => {
    const start = startOf(`${'word '.repeat(100)}\n\n`.repeat(SHORT / 400));
    expect(start.length).toBeGreaterThan(7000);
    expect(start.endsWith('word ')).toBe(true);
  });
});
