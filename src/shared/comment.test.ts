import { describe, expect, it } from 'vitest';
import {
  awaitingClaude,
  cleanBody,
  describeAnchor,
  MAX_BODY,
  MAX_MESSAGES,
  parseAnchor,
  parseThread,
  sortThreads,
  type Thread,
} from './comment.ts';

const element = {
  kind: 'element',
  page: '/a',
  selector: 'h1',
  text: 'Hi',
  html: '<h1>Hi</h1>',
  offset: { x: 0, y: 1 },
};
const message = (over: object = {}) => ({
  id: 'm1',
  author: { kind: 'person', name: 'Sam' },
  body: ' hello ',
  createdAt: '2026-01-01T00:00:00Z',
  ...over,
});
const raw = (over: object = {}) => ({ id: 't1', anchor: element, messages: [message()], ...over });
const make = (over: object = {}): Thread => parseThread(raw(over)) as Thread;
const reply = (kind: string, createdAt: string) =>
  message({ id: `r${createdAt.slice(8, 10)}`, author: { kind, name: 'n' }, createdAt });

describe('cleanBody', () => {
  it('trims, and refuses empty, non-string and over-long bodies', () => {
    expect(cleanBody('  hi \n')).toBe('hi');
    expect(cleanBody('   ')).toBeNull();
    expect(cleanBody(5)).toBeNull();
    expect(cleanBody('x'.repeat(MAX_BODY))).toHaveLength(MAX_BODY);
    expect(cleanBody('x'.repeat(MAX_BODY + 1))).toBeNull();
  });
});

describe('parseAnchor', () => {
  it('keeps only the known fields of each kind', () => {
    expect(parseAnchor({ ...element, extra: 1 })).toEqual(element);
    expect(parseAnchor({ kind: 'screen', page: '/a', offset: { x: 0.5, y: 0.5 }, extra: 1 })).toEqual({
      kind: 'screen',
      page: '/a',
      offset: { x: 0.5, y: 0.5 },
    });
    expect(parseAnchor({ kind: 'canvas', x: -3, y: 4, extra: 1 })).toEqual({ kind: 'canvas', x: -3, y: 4 });
  });

  it('refuses offsets outside the box, and pages that leave the app', () => {
    expect(parseAnchor({ ...element, offset: { x: 1.01, y: 0 } })).toBeNull();
    expect(parseAnchor({ ...element, offset: { x: -0.1, y: 0 } })).toBeNull();
    expect(parseAnchor({ ...element, offset: { x: Number.NaN, y: 0 } })).toBeNull();
    expect(parseAnchor({ ...element, offset: undefined })).toBeNull();
    expect(parseAnchor({ ...element, page: '//evil.example' })).toBeNull();
    expect(parseAnchor({ kind: 'screen', page: 'a', offset: { x: 0, y: 0 } })).toBeNull();
  });

  it('refuses canvas spots that are not finite or are absurdly far', () => {
    expect(parseAnchor({ kind: 'canvas', x: Number.POSITIVE_INFINITY, y: 0 })).toBeNull();
    expect(parseAnchor({ kind: 'canvas', x: 1e7, y: -1e7 })).not.toBeNull();
    expect(parseAnchor({ kind: 'canvas', x: 1e7 + 1, y: 0 })).toBeNull();
    expect(parseAnchor({ kind: 'canvas', x: '1', y: 0 })).toBeNull();
  });

  it('refuses unknown kinds, an element with no selector, and non-objects', () => {
    expect(parseAnchor({ ...element, kind: 'other' })).toBeNull();
    expect(parseAnchor({ ...element, selector: '' })).toBeNull();
    expect(parseAnchor(null)).toBeNull();
    expect(parseAnchor([element])).toBeNull();
    expect(parseAnchor('canvas')).toBeNull();
  });
});

describe('parseThread', () => {
  it('reads a thread, trimming bodies and defaulting what is missing', () => {
    expect(parseThread(raw())).toEqual({
      id: 't1',
      anchor: element,
      resolved: false,
      createdAt: '2026-01-01T00:00:00Z',
      messages: [{ ...message(), body: 'hello' }],
    });
  });

  it('drops unusable messages but refuses a thread left with none', () => {
    const t = parseThread(raw({ messages: [message({ id: 'bad id' }), message({ id: 'm2' }), message({ body: '' })] }));
    expect(t?.messages.map((m) => m.id)).toEqual(['m2']);
    expect(parseThread(raw({ messages: [message({ author: { kind: 'robot', name: 'x' } })] }))).toBeNull();
    expect(parseThread(raw({ messages: [] }))).toBeNull();
    expect(parseThread(raw({ messages: 'no' }))).toBeNull();
    expect(parseThread(raw({ id: 'a b' }))).toBeNull();
    expect(parseThread(raw({ anchor: { kind: 'x' } }))).toBeNull();
  });

  it('reads no more than MAX_MESSAGES messages', () => {
    const messages = Array.from({ length: MAX_MESSAGES + 5 }, (_, i) => message({ id: `m${i}` }));
    expect(parseThread(raw({ messages }))?.messages).toHaveLength(MAX_MESSAGES);
  });

  it('keeps an issue only when its address is a github.com issue', () => {
    const issue = { number: 7, url: 'https://github.com/o/r/issues/7', closed: true };
    expect(parseThread(raw({ issue: { ...issue, extra: 1 } }))?.issue).toEqual(issue);
    expect(parseThread(raw({ issue: { number: 7, url: issue.url, closed: 'yes' } }))?.issue).toEqual({
      number: 7,
      url: issue.url,
    });
    for (const bad of [
      { number: 7, url: 'http://github.com/o/r/issues/7' },
      { number: 7, url: 'https://github.com.evil.example/o/r/issues/7' },
      { number: 7, url: 'https://github.com/o/r/issues/7/../../x' },
      { number: 0, url: issue.url },
      { number: 1.5, url: issue.url },
    ]) {
      expect(parseThread(raw({ issue: bad }))).not.toHaveProperty('issue');
    }
  });

  it('reads askedClaude only with both fields, and resolved only when exactly true', () => {
    expect(parseThread(raw({ askedClaude: { at: 'x', by: 'Sam', extra: 1 } }))?.askedClaude).toEqual({
      at: 'x',
      by: 'Sam',
    });
    expect(parseThread(raw({ askedClaude: { at: 'x' } }))).not.toHaveProperty('askedClaude');
    expect(parseThread(raw({ resolved: 'true' }))?.resolved).toBe(false);
    expect(parseThread(raw({ resolved: true }))?.resolved).toBe(true);
  });
});

describe('awaitingClaude', () => {
  const asked = { at: '2026-01-02T00:00:00Z', by: 'Sam' };

  it('is false when nobody asked, or the thread is resolved', () => {
    expect(awaitingClaude(make())).toBe(false);
    expect(awaitingClaude(make({ askedClaude: asked, resolved: true }))).toBe(false);
  });

  it('is true until Claude answers, and again when asked after its answer or a person replies', () => {
    expect(awaitingClaude(make({ askedClaude: asked }))).toBe(true);
    const answered = [message(), reply('claude', '2026-01-03T00:00:00Z')];
    expect(awaitingClaude(make({ askedClaude: asked, messages: answered }))).toBe(false);
    const askedAgain = { ...asked, at: '2026-01-04T00:00:00Z' };
    expect(awaitingClaude(make({ askedClaude: askedAgain, messages: answered }))).toBe(true);
    const replied = [...answered, reply('person', '2026-01-05T00:00:00Z')];
    expect(awaitingClaude(make({ askedClaude: asked, messages: replied }))).toBe(true);
  });
});

describe('sortThreads', () => {
  it('orders oldest first, ties by id, without changing the input', () => {
    const input = [
      make({ id: 'b', createdAt: '2026-01-01' }),
      make({ id: 'a', createdAt: '2026-01-01' }),
      make({ id: 'c', createdAt: '2025-12-31' }),
    ];
    expect(sortThreads(input).map((t) => t.id)).toEqual(['c', 'a', 'b']);
    expect(input.map((t) => t.id)).toEqual(['b', 'a', 'c']);
  });
});

describe('describeAnchor', () => {
  const el = (text: string) => parseAnchor({ ...element, text }) as Thread['anchor'];

  it('names a canvas spot, a screen by its page, and an element by its text', () => {
    expect(describeAnchor({ kind: 'canvas', x: 0, y: 0 })).toBe('On the canvas');
    expect(describeAnchor({ kind: 'screen', page: '/p', offset: { x: 0, y: 0 } })).toBe('/p');
    expect(describeAnchor(el(' a \n b '))).toBe('“a b” · /a');
  });

  it('clips long text to 40 characters and falls back to the selector with no text', () => {
    expect(describeAnchor(el('x'.repeat(60)))).toBe(`“${'x'.repeat(39)}…” · /a`);
    expect(describeAnchor(el('  '))).toBe('h1 · /a');
  });

  it('says the page as it is told to', () => {
    const nameOf = (page: string) => `<${page}>`;
    expect(describeAnchor({ kind: 'screen', page: '/p', offset: { x: 0, y: 0 } }, nameOf)).toBe('</p>');
    expect(describeAnchor(el('a'), nameOf)).toBe('“a” · </a>');
  });
});
