import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { COMMAND_SCOPE, type Turn } from '../shared/claude.ts';
import { approvalFor, besideNote, longDetailNote, runGrantNote, runGrantTitle } from './approvalDetail.ts';
import { ClaudePanel } from './ClaudePanel.tsx';

const lines = (n: number) => Array.from({ length: n }, () => 'ls').join('\n');

describe('besideNote', () => {
  const turn = (id: string, status: Turn['status']): Turn => ({ id, prompt: id, status, parts: [] });

  it('says why a command asks each time only while two requests are running', () => {
    const two = [turn('a', 'running'), turn('b', 'running')];
    expect(besideNote({ tool: 'Bash' }, two)).toContain('Another request is running too');
    expect(besideNote({ tool: 'Edit' }, two)).toBeNull();
    expect(besideNote({ tool: 'Bash' }, [turn('a', 'running'), turn('b', 'queued')])).toBeNull();
  });
});

describe('runGrantNote', () => {
  it('says what a command grant covers, including that it can change files', () => {
    const note = runGrantNote(COMMAND_SCOPE);
    expect(note).toContain('any command');
    expect(note).toContain('without asking again until this run ends');
    expect(note).toContain('change files in your project');
    expect(runGrantTitle(COMMAND_SCOPE)).toContain('change files in your project');
  });

  it('keeps a file grant to its folder, and still says commands ask', () => {
    expect(runGrantNote('Edit on files in src')).toBe(
      'Allow for this run: Edit on files in src, until this run ends. Anything else still asks.',
    );
    expect(runGrantTitle('Edit on files in src')).toContain('Commands and anything on the network still ask');
  });
});

describe('longDetailNote', () => {
  it('says nothing about something short', () => {
    expect(longDetailNote('ls -la')).toBeNull();
    expect(longDetailNote(lines(12))).toBeNull();
    expect(longDetailNote('x'.repeat(500))).toBeNull();
  });

  it('counts lines', () => {
    expect(longDetailNote(lines(13))).toBe('13 lines. Scroll through all of it before you allow it.');
  });

  it('counts length too: one line can hide as much', () => {
    expect(longDetailNote('x'.repeat(501))).toBe('501 characters. Scroll through all of it before you allow it.');
    expect(longDetailNote('x'.repeat(100_000))).toContain('100000 characters');
  });
});

describe('which request an approval is for', () => {
  const turn = (more: object) =>
    ({ id: 'r1', prompt: 'Make it\n  bolder', status: 'running', parts: [], ...more }) as Turn;

  it('is what the person asked, on one line, and never the selector it was about', () => {
    const asked = turn({
      about: '#root > main.page > section.card on Home',
      selector: '#root > main.page > section.card',
    });
    expect(approvalFor({ turn: 'r1' }, [asked])).toBe('Make it bolder');
  });

  it('is what the canvas calls it when nobody typed it', () => {
    expect(approvalFor({ turn: 'r1' }, [turn({ title: '3 edits on /pricing' })])).toBe('3 edits on /pricing');
    expect(approvalFor({ turn: 'r2' }, [turn({})])).toBeNull();
  });
});

describe('the approval card', () => {
  const card = (detail: string, turns: Turn[] = [], more: object = {}) =>
    renderToStaticMarkup(
      createElement(ClaudePanel, {
        turns,
        agent: 'claude',
        agents: [{ id: 'claude', name: 'Claude' }],
        approvals: [{ id: 'a', turn: 'r2', tool: 'Bash', detail, ...more }],
        error: null,
        working: false,
        target: null,
        onAsk: vi.fn(),
        onApprove: vi.fn(),
        onStop: vi.fn(),
        sayings: [],
        onClear: vi.fn(),
      } as never),
    );

  it('warns about a long command on one line', () => {
    expect(card('x'.repeat(100_000))).toContain('100000 characters. Scroll through');
  });

  it('says its lines, and the agent’s own words as the agent’s', () => {
    const html = card('ls', [], {
      notes: [{ text: 'It runs in the folder', value: 'packages/a' }],
      says: 'The canvas says <b>yes</b>',
    });
    expect(html).toContain('<p class="claude-approval-note">It runs in the folder <code>packages/a</code></p>');
    expect(html).toContain('Claude says: <q>The canvas says &lt;b&gt;yes&lt;/b&gt;</q>');
    expect(card('ls')).not.toContain('says:');
  });

  it('shows a refused command to copy, with the canvas’s words and the agent’s apart', () => {
    const part = { kind: 'refused', text: 'npm install x', why: 'packages', says: 'Safe <b>now</b>' } as const;
    const shown = (more: object) =>
      card('ls', [{ id: 'r1', prompt: 'Ask', status: 'done', parts: [{ ...part, ...more }] }]);
    const html = shown({ copy: true, in: 'packages/a' });
    expect(html).toContain('Packages are installed by you, not from here.');
    expect(html).toContain('<code>npm install x</code>');
    expect(html).toContain('for the folder <code>packages/a</code>');
    expect(html).toContain('Check the package&#x27;s name before you run it.');
    expect(html).toContain('Claude says: <q>Safe &lt;b&gt;now&lt;/b&gt;</q>');
    expect(html).toContain('>Copy</span></button>');
    const read = shown({ cut: true });
    expect(read).toContain('This can&#x27;t run from here. If you want it, run it yourself after reading it.');
    expect(read).toContain('Claude asked for:');
    expect(read).toContain('There is more of it than is shown here.');
    expect(read).not.toContain('>Copy<');
  });

  it('says which request it is for, whichever came last', () => {
    const turns = ['r1', 'r2', 'r3'].map((id): Turn => ({ id, prompt: `Ask ${id}`, status: 'queued', parts: [] }));
    expect(card('ls', turns)).toContain('For: Ask r2');
    expect(card('ls')).not.toContain('For:');
  });

  it('cuts a long request to a line, with all of it in the title', () => {
    const prompt = 'x'.repeat(500);
    const html = card('ls', [{ id: 'r2', prompt, status: 'running', parts: [] }]);
    expect(html).toContain(`title="${prompt}">For: ${'x'.repeat(99)}…<`);
  });

  it("doesn't warn about a short one", () => {
    expect(card('ls')).not.toContain('Scroll through');
  });
});
