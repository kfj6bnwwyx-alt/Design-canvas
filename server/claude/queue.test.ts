import { describe, expect, it } from 'vitest';
import type { AskRequest } from '../../src/shared/claude.ts';
import { RunQueue } from './queue.ts';

const ask: AskRequest = { prompt: 'a', mode: 'change' };

describe('RunQueue', () => {
  it('says a key is over only once nothing else is using it', () => {
    const q = new RunQueue();
    q.add('r1', ask, 'thread:t');
    q.started('r1');
    q.add('r2', ask, 'thread:t');
    expect(q.finished('r1')).toBeUndefined();
    expect(q.finished('r2')).toBe('thread:t');
  });

  it('lets the same request be asked again once a waiting one is dropped', () => {
    const q = new RunQueue();
    q.add('r1', ask, 'edits');
    expect(q.waiting('edits')).toBe('r1');
    expect(q.finished('r1')).toBe('edits');
    expect(q.waiting('edits')).toBeUndefined();
  });
});
