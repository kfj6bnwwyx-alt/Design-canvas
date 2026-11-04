import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { longDetailNote } from './approvalDetail.ts';
import { ClaudePanel } from './ClaudePanel.tsx';

const lines = (n: number) => Array.from({ length: n }, () => 'ls').join('\n');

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

describe('the approval card', () => {
  const card = (detail: string) =>
    renderToStaticMarkup(
      createElement(ClaudePanel, {
        turns: [],
        agent: 'claude',
        agents: [{ id: 'claude', name: 'Claude' }],
        approvals: [{ id: 'a', tool: 'Bash', detail }],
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

  it("doesn't warn about a short one", () => {
    expect(card('ls')).not.toContain('Scroll through');
  });
});
