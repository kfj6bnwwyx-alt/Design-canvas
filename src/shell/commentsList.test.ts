import { describe, expect, it } from 'vitest';
import { commentsListSays } from './commentsList.ts';

describe('commentsListSays', () => {
  it('does not call an unloaded list empty', () => {
    expect(commentsListSays('loading', { all: 0, shown: 0 }, 'open')).toBe('loading');
    expect(commentsListSays('failed', { all: 0, shown: 0 }, 'open')).toBe('failed');
  });

  it('says empty only once the list has arrived', () => {
    expect(commentsListSays('ready', { all: 0, shown: 0 }, 'open')).toBe('empty');
  });

  it('shows the threads it has, whatever the load', () => {
    expect(commentsListSays('failed', { all: 2, shown: 1 }, 'open')).toBe('threads');
    expect(commentsListSays('ready', { all: 2, shown: 2 }, 'resolved')).toBe('threads');
  });

  it('says which kind is missing when the filter hides every thread', () => {
    expect(commentsListSays('ready', { all: 2, shown: 0 }, 'open')).toBe('none-open');
    expect(commentsListSays('ready', { all: 2, shown: 0 }, 'resolved')).toBe('none-resolved');
  });
});
