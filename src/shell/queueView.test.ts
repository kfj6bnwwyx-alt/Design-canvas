import { describe, expect, it } from 'vitest';
import type { Turn } from '../shared/claude.ts';
import { hasStarted, queuedAsks, tooLate } from './queueView.ts';

const turn = (id: string, over: Partial<Turn> = {}): Turn => ({
  id,
  prompt: `Ask ${id}`,
  status: 'queued',
  parts: [],
  ...over,
});

describe('queuedAsks', () => {
  it('is what waits, in order, each with its words, why it waits and whether they can be changed', () => {
    const turns = [
      turn('a', { status: 'running' }),
      turn('b', { waits: 'page', about: 'Home', editable: true, prompt: 'Make\nit blue' }),
      turn('c', { waits: 'behind', title: '2 edits on /' }),
      turn('d', { status: 'stopped' }),
    ];
    expect(queuedAsks(turns)).toEqual([
      {
        id: 'b',
        name: 'Make it blue',
        text: 'Make\nit blue',
        about: 'Home',
        why: 'Waiting: a run is on this page',
        editable: true,
      },
      {
        id: 'c',
        name: '2 edits on /',
        text: 'Ask c',
        why: 'Waiting: a request before it goes first',
        editable: false,
      },
    ]);
    expect(turns.filter(hasStarted).map((t) => t.id)).toEqual(['a', 'd']);
  });
});

describe('tooLate', () => {
  const edit = { id: 'a', was: 'Ask a', text: 'Ask a better thing' };

  it('is no matter while the request waits', () => {
    expect(tooLate(edit, [turn('a')])).toBeNull();
  });

  it('says so once it started or went, and is empty when nothing had been changed', () => {
    expect(tooLate(edit, [turn('a', { status: 'running' })])).toContain('started before you saved');
    expect(tooLate(edit, [])).toContain('gone from the queue');
    expect(tooLate({ ...edit, text: 'Ask a ' }, [turn('a', { status: 'running' })])).toBe('');
  });
});
