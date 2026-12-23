import { describe, expect, it } from 'vitest';
import type { Thread } from '../../src/shared/comment.ts';
import { EditTakes, RUN_TAKER } from '../editTakes.ts';
import { claimThread, freeThread, HELD_BY_SESSION, THREAD_KEY } from './threadTakes.ts';

const session = { id: 's1', name: 'another connected session' };
const thread = (asked: boolean): Thread => ({
  id: 't_1',
  anchor: { kind: 'canvas', x: 0, y: 0 },
  resolved: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  messages: [
    { id: 'm_1', author: { kind: 'person', name: 'You' }, body: 'Fix', createdAt: '2026-01-01T00:00:00.000Z' },
  ],
  ...(asked && { askedClaude: { at: '2026-01-01T00:00:00.000Z', by: 'You' } }),
});
const get = (t: Thread) => () => t;

describe('a thread asked of Claude', () => {
  it('is taken by the run that starts on it, or keeps the run from starting when a session has it', () => {
    const takes = new EditTakes();
    expect(claimThread(`${THREAD_KEY}t_1`, takes, get(thread(true)))).toBeUndefined();
    expect(takes.heldFrom('t_1', session)?.by).toEqual(RUN_TAKER);

    const other = new EditTakes();
    other.take('t_1', session);
    expect(claimThread(`${THREAD_KEY}t_1`, other, get(thread(true)))).toBe(HELD_BY_SESSION);
    expect(claimThread('edits', other, get(thread(true)))).toBeUndefined();
  });

  it('is nobody’s once it stops waiting, or is asked anew', () => {
    for (const [event, t] of [
      ['replied', thread(false)],
      ['asked', thread(true)],
      ['deleted', thread(true)],
    ] as const) {
      const takes = new EditTakes();
      takes.take('t_1', session);
      freeThread(takes, event, t);
      expect(takes.heldFrom('t_1', RUN_TAKER)).toBeUndefined();
    }
    const takes = new EditTakes();
    takes.take('t_1', session);
    freeThread(takes, 'moved', thread(true));
    expect(takes.heldFrom('t_1', RUN_TAKER)).toBeDefined();
  });
});
