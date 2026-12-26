import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { NO_CLAUDE, type Turn, WAITS } from '../shared/claude.ts';
import { ClaudePanel } from './ClaudePanel.tsx';
import { requestName, runRows, waitingNote } from './runsView.ts';

const turn = (id: string, over: Partial<Turn> = {}): Turn => ({
  id,
  prompt: `Ask ${id}`,
  status: 'running',
  parts: [],
  ...over,
});

describe('requestName', () => {
  it('is what the canvas calls it, or what was asked, on one line', () => {
    expect(requestName(turn('a', { title: '2 edits on /' }))).toBe('2 edits on /');
    expect(requestName(turn('a', { prompt: ' Make\n it  blue ' }))).toBe('Make it blue');
  });
});

describe('runRows', () => {
  it('is nothing until two are going, so one looks as it always has', () => {
    expect(runRows([turn('a'), turn('b', { status: 'queued' })], [{ turn: 'a', text: 'Reading' }])).toEqual([]);
  });

  it('numbers them in the order they were asked, each with what it last said itself', () => {
    const turns = [turn('old', { status: 'done' }), turn('a'), turn('b')];
    const rows = runRows(turns, [{ turn: 'b', text: 'Reading b' }, { text: 'A session' }]);
    expect(rows).toEqual([
      { id: 'a', number: 1, about: 'Ask a', status: null },
      { id: 'b', number: 2, about: 'Ask b', status: { turn: 'b', text: 'Reading b' } },
    ]);
  });
});

describe('waitingNote', () => {
  it('says the one reason there is where one runs at a time, and which it is where two may', () => {
    expect(waitingNote({})).toBe('Waiting for the last request to finish');
    expect(waitingNote({ waits: 'page' })).toBe('Waiting: a run is on this page');
    expect(waitingNote({ waits: 'full' })).toBe('Waiting: two runs are going');
    expect(new Set(WAITS.map((waits) => waitingNote({ waits }))).size).toBe(WAITS.length);
  });
});

describe('the panel', () => {
  const panel = (turns: Turn[]) =>
    renderToStaticMarkup(
      createElement(ClaudePanel, {
        ...NO_CLAUDE,
        unavailable: null,
        turns,
        error: null,
        working: turns.length > 0,
        sayings: [{ turn: 'a', text: 'Reading the header' }],
        target: null,
        onAsk: vi.fn(),
        onApprove: vi.fn(),
        onAnswer: vi.fn(),
        onStop: vi.fn(),
        onReword: vi.fn(),
        onUnqueue: vi.fn(),
        onClear: vi.fn(),
        onChoose: vi.fn(),
      }),
    );

  it('says nothing more with one going and one waiting than it did when only one could', () => {
    const html = panel([turn('a'), turn('b', { status: 'queued' })]);
    expect(html).not.toContain('runs-strip');
    expect(html).toContain('Waiting for the last request to finish');
    expect(html).toContain('>Stop</button>');
    expect(html).not.toContain('Stop all');
  });

  it('shows what waits by itself, between the conversation and the message box, whose button says it adds to it', () => {
    const html = panel([turn('a'), turn('b', { status: 'queued', editable: true }), turn('c', { status: 'queued' })]);
    const [log, queue, box] = ['claude-log', 'claude-queue', 'claude-compose'].map((c) => html.indexOf(`class="${c}"`));
    expect(log).toBeLessThan(queue);
    expect(queue).toBeLessThan(box);
    for (const text of ['2 in the queue', 'Edit: Ask b', 'Remove: Ask b', 'Remove: Ask c', 'Add to queue'])
      expect(html).toContain(text);
    expect(html).not.toContain('Edit: Ask c');
    // With nothing going the box sends, and there is no queue.
    expect(panel([])).not.toContain('claude-queue');
    expect(panel([])).toContain('>Send</button>');
  });

  it('lists two going above the conversation, each with its own Stop, and the button below stops them all', () => {
    const html = panel([turn('a'), turn('b', { beside: true })]);
    expect(html.indexOf('runs-strip')).toBeLessThan(html.indexOf('claude-log'));
    for (const text of ['2 runs', 'Reading the header', 'Working on it', 'Stop: Ask a', 'Stop: Ask b', 'Stop all'])
      expect(html).toContain(text);
    expect(html).toContain('Started beside another run, without the earlier conversation');
  });
});
