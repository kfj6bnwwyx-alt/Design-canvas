import { describe, expect, it } from 'vitest';
import type { Thread } from './comment.ts';
import { mentionAt, mentionable, mentionsClaude, splitMentions, suggestNames, threadMentions } from './mentions.ts';

const thread = (...messages: [string, string][]): Thread => ({
  id: 't1',
  anchor: { kind: 'canvas', x: 0, y: 0 },
  resolved: false,
  createdAt: '2026-10-31T10:00:00.000Z',
  messages: messages.map(([name, body], i) => ({
    id: `m${i}`,
    author: name === 'Claude' ? { kind: 'claude', name } : { kind: 'person', name },
    body,
    createdAt: '2026-10-31T10:00:00.000Z',
  })),
});

describe('splitMentions', () => {
  it('picks out known names after an @ at a word start, longest first, any case', () => {
    expect(splitMentions('@ana and @Ana Lee, look', ['Ana', 'Ana Lee'])).toEqual([
      { text: '@ana', mention: 'Ana' },
      { text: ' and ' },
      { text: '@Ana Lee', mention: 'Ana Lee' },
      { text: ', look' },
    ]);
  });

  it('leaves emails, unknown names and partial words alone', () => {
    expect(splitMentions('mail ana@x.com or @bob or @Anabel', ['Ana'])).toEqual([
      { text: 'mail ana@x.com or @bob or @Anabel' },
    ]);
  });
});

describe('mentionsClaude', () => {
  it('needs @Claude as a whole word', () => {
    expect(mentionsClaude('@Claude can you tighten this?')).toBe(true);
    expect(mentionsClaude('ping @claude.')).toBe(true);
    expect(mentionsClaude('Claude, look')).toBe(false);
    expect(mentionsClaude('@Claudette')).toBe(false);
  });
});

describe('threadMentions', () => {
  it("counts other people's mentions of a name, not your own", () => {
    expect(threadMentions(thread(['Ana', 'hi @Bo']), 'Bo')).toBe(true);
    expect(threadMentions(thread(['Bo', 'note to self @Bo']), 'Bo')).toBe(false);
    expect(threadMentions(thread(['Claude', 'Done, @Bo']), 'Bo')).toBe(true);
  });
});

describe('mentionable', () => {
  it('is Claude, you, and everyone who has written', () => {
    expect(mentionable([thread(['Ana', 'a'], ['Claude', 'b'], ['Ana', 'c'])], 'Bo')).toEqual(['Claude', 'Bo', 'Ana']);
  });
});

describe('mentionAt', () => {
  it('finds the mention being typed at the caret', () => {
    expect(mentionAt('hey @Cl', 7)).toEqual({ start: 4, query: 'Cl' });
    expect(mentionAt('@', 1)).toEqual({ start: 0, query: '' });
    expect(mentionAt('hey @Claude done', 16)).toBeNull();
    expect(mentionAt('a@b', 3)).toBeNull();
  });
});

describe('suggestNames', () => {
  it('lists names starting with the query first', () => {
    expect(suggestNames(['Claude', 'Ana', 'Lana'], 'an')).toEqual(['Ana', 'Lana']);
    expect(suggestNames(['Claude', 'Ana'], '')).toEqual(['Claude', 'Ana']);
  });
});
