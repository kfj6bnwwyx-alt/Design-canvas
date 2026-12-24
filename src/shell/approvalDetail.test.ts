import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { COMMAND_SCOPE, type Turn } from '../shared/claude.ts';
import { approvalFor, longDetailNote, runGrantNote, runGrantTitle } from './approvalDetail.ts';
import { ClaudePanel } from './ClaudePanel.tsx';

const lines = (n: number) => Array.from({ length: n }, () => 'ls').join('\n');

describe('runGrantNote', () => {
  it('says what a command grant covers, including that it can change files', () => {
    const note = runGrantNote(COMMAND_SCOPE);
    expect(note).toContain('any command');
    expect(note).toContain('until this run ends');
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

  it('is what it was about, or else what was asked, on one line and cut short', () => {
    expect(approvalFor({ turn: 'r1' }, [turn({ about: '.card on Home' })])).toBe('.card on Home');
    expect(approvalFor({ turn: 'r1' }, [turn({})])).toBe('Make it bolder');
    expect(approvalFor({ turn: 'r1' }, [turn({ prompt: 'x'.repeat(500) })])).toHaveLength(100);
    expect(approvalFor({ turn: 'r2' }, [turn({})])).toBeNull();
  });
});

describe('the approval card', () => {
  const card = (detail: string, turns: Turn[] = []) =>
    renderToStaticMarkup(
      createElement(ClaudePanel, {
        turns,
        agent: 'claude',
        agents: [{ id: 'claude', name: 'Claude' }],
        approvals: [{ id: 'a', turn: 'r2', tool: 'Bash', detail }],
        error: null,
        working: false,
        target: null,
        onAsk: vi.fn(),
        onApprove: vi.fn(),
        onStop: vi.fn(),
        onClear: vi.fn(),
      } as never),
    );

  it('warns about a long command on one line', () => {
    expect(card('x'.repeat(100_000))).toContain('100000 characters. Scroll through');
  });

  it('says which request it is for, whichever came last', () => {
    const turns = ['r1', 'r2', 'r3'].map((id): Turn => ({ id, prompt: `Ask ${id}`, status: 'queued', parts: [] }));
    expect(card('ls', turns)).toContain('For: Ask r2');
    expect(card('ls')).not.toContain('For:');
  });

  it("doesn't warn about a short one", () => {
    expect(card('ls')).not.toContain('Scroll through');
  });
});
