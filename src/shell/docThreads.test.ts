import { describe, expect, it } from 'vitest';
import type { CommentAnchor, Thread } from '../shared/comment.ts';
import { countLabel, isOnHiddenDoc, namesFor, openOnDoc } from './docThreads.ts';

const thread = (anchor: CommentAnchor, resolved = false): Thread => ({
  id: 't',
  anchor,
  resolved,
  createdAt: '',
  messages: [],
});

describe('the comments on a document', () => {
  it('counts the open threads on that document alone', () => {
    const threads = [
      thread({ kind: 'doc', slug: 'pricing' }),
      thread({ kind: 'doc', slug: 'pricing' }, true),
      thread({ kind: 'doc', slug: 'plans' }),
      thread({ kind: 'canvas', x: 0, y: 0 }),
    ];
    expect(openOnDoc(threads, 'pricing')).toBe(1);
    expect([1, 2].map(countLabel)).toEqual(['1 comment', '2 comments']);
  });

  it('offers no mention of Claude on a document hidden from AI', () => {
    expect(namesFor({}, ['Claude', 'Ana'])).toEqual(['Claude', 'Ana']);
    expect(namesFor({ hiddenFromAI: true }, ['Claude', 'Ana'])).toEqual(['Ana']);
  });

  it('tells a comment on a hidden document from one on any other', () => {
    const docs = [{ slug: 'pricing', hiddenFromAI: true }, { slug: 'plans' }];
    expect(isOnHiddenDoc({ kind: 'doc', slug: 'pricing' }, docs)).toBe(true);
    expect(isOnHiddenDoc({ kind: 'doc', slug: 'plans' }, docs)).toBe(false);
    expect(isOnHiddenDoc({ kind: 'canvas', x: 0, y: 0 }, docs)).toBe(false);
  });
});
