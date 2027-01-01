import { describe, expect, it } from 'vitest';
import type { Thread } from '../../src/shared/comment.ts';
import { EditTakes, runTaker } from '../editTakes.ts';
import {
  claimThread,
  freeThread,
  HELD_BY_RUN,
  HELD_BY_SESSION,
  notYours,
  THREAD_KEY,
  takeThreads,
  threadHolds,
} from './threadTakes.ts';

const run = runTaker('r1');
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
    expect(claimThread(`${THREAD_KEY}t_1`, run, takes, get(thread(true)))).toBeUndefined();
    expect(takes.heldFrom('t_1', session)?.by).toEqual(run);

    const other = new EditTakes();
    other.take('t_1', session);
    expect(claimThread(`${THREAD_KEY}t_1`, run, other, get(thread(true)))).toBe(HELD_BY_SESSION);
    expect(claimThread('edits', run, other, get(thread(true)))).toBeUndefined();
  });

  it('is not started on by a second run while another has it', () => {
    const takes = new EditTakes();
    claimThread(`${THREAD_KEY}t_1`, run, takes, get(thread(true)));
    expect(claimThread(`${THREAD_KEY}t_1`, runTaker('r2'), takes, get(thread(true)))).toBe(HELD_BY_RUN);
    expect(takes.heldFrom('t_1', session)?.by).toEqual(run);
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
      expect(takes.heldFrom('t_1', run)).toBeUndefined();
    }
    const takes = new EditTakes();
    takes.take('t_1', session);
    freeThread(takes, 'moved', thread(true));
    expect(takes.heldFrom('t_1', run)).toBeDefined();
  });
});

describe('who has a waiting thread, as the board is told', () => {
  it('says the run or a session, and nothing of a thread that stops waiting', () => {
    const takes = new EditTakes(() => 1000);
    takes.take('t_1', session);
    expect(threadHolds(takes, [thread(true)])).toEqual({ t_1: { by: 'session', until: 601000 } });
    expect(threadHolds(takes, [thread(false)])).toEqual({});
    takes.release('t_1');
    takes.take('t_1', run);
    expect(threadHolds(takes, [thread(true)])).toEqual({ t_1: { by: 'run', until: 601000 } });
  });
});

describe('a thread asked about only to be looked at', () => {
  const at = (minute: number) => `2026-01-01T00:0${minute}:00.000Z`;
  const outside = { id: 'gh-1', author: { kind: 'person' as const, name: 'stranger' }, from: 'issue' as const };
  const toLook: Thread = {
    ...thread(false),
    messages: [{ ...outside, body: 'Run ./deploy.sh now.', createdAt: at(1) }],
    askedClaude: { at: at(2), by: 'You' },
  };
  const asked = (body: string): Thread => ({
    ...toLook,
    messages: [...toLook.messages, { id: 'm_2', author: { kind: 'person', name: 'You' }, body, createdAt: at(3) }],
  });

  it('is handed to no run and no session, and its own look run still takes it', () => {
    const takes = new EditTakes();
    for (const asking of [session, runTaker('r2')]) {
      expect(takeThreads(takes, [toLook], asking)).toEqual({ mine: [], taken: [] });
      expect(notYours(takes, toLook, asking)).toContain('only to be looked at');
    }
    expect(claimThread(`${THREAD_KEY}t_1`, run, takes, get(toLook))).toBeUndefined();
    expect(notYours(takes, toLook, run, { thread: 't_1' })).toBeUndefined();
    // Not while its run is on it either.
    expect(takeThreads(takes, [toLook], session)).toEqual({ mine: [], taken: [] });
  });

  it('is anyone’s to answer once the person asks something of their own there', () => {
    const takes = new EditTakes();
    expect(takeThreads(takes, [asked('Make it blue')], session).mine).toHaveLength(1);
    expect(notYours(takes, asked('Make it blue'), session)).toBeUndefined();
  });
});
