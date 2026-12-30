import { describe, expect, it } from 'vitest';
import { commentsLabel, commentsListSays, countShown, openCount } from './commentsList.ts';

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

describe('the count of open threads', () => {
  it('counts the ones not resolved', () => {
    expect(openCount([{ resolved: false }, { resolved: true }, { resolved: false }])).toBe(2);
  });

  it('names the exact number', () => {
    expect(commentsLabel(0)).toBe('Comments');
    expect(commentsLabel(2)).toBe('Comments, 2 open');
    expect(commentsLabel(120)).toBe('Comments, 120 open');
  });

  it('is drawn as 99+ past 99', () => {
    expect(countShown(99)).toBe('99');
    expect(countShown(100)).toBe('99+');
  });
});
