import { describe, expect, it } from 'vitest';
import type { CommentAnchor, Thread } from './comment.ts';
import { describedAnew, isUnderOlderList } from './describedAgain.ts';
import { draftPage } from './drafts.ts';

const LIST = ['.balance'];
const anchor: Extract<CommentAnchor, { kind: 'element' }> = {
  kind: 'element',
  page: '/account',
  selector: 'div.card',
  text: 'Balance of Jane $5',
  html: '<div class="card">Balance of Jane <span class="balance">$5</span></div>',
  offset: { x: 0.5, y: 0.5 },
};
const now = {
  page: '/account',
  selector: 'main > div.card',
  text: 'Balance of Jane ██',
  html: '<div class="card">Balance of Jane <span class="balance" data-canvas-masked="">██</span></div>',
  leftOut: LIST,
};
const threadOn = (a: CommentAnchor, more: Partial<Thread> = {}): Thread => ({
  id: 't1',
  anchor: a,
  resolved: false,
  createdAt: '2027-01-01T00:00:00.000Z',
  messages: [
    { id: 'm1', author: { kind: 'person', name: 'Ana' }, body: 'Tidy', createdAt: '2027-01-01T00:00:00.000Z' },
  ],
  ...more,
});

describe('isUnderOlderList', () => {
  it('is a comment on an element recorded leaving out less than is named now', () => {
    expect(isUnderOlderList(threadOn(anchor), LIST)).toBe(true);
    expect(isUnderOlderList(threadOn({ ...anchor, leftOut: ['.name'] }), ['.name', '.balance'])).toBe(true);
    expect(isUnderOlderList(threadOn({ ...anchor, leftOut: LIST }), LIST)).toBe(false);
    expect(isUnderOlderList(threadOn(anchor), [])).toBe(false);
  });

  it('is never one from an issue, on a draft, or on anything but an element', () => {
    expect(
      isUnderOlderList(threadOn(anchor, { issue: { number: 1, url: 'https://github.com/a/b/issues/1' } }), LIST),
    ).toBe(false);
    const pulled = {
      id: 'gh-1',
      author: { kind: 'person' as const, name: 'x' },
      body: 'b',
      createdAt: 'c',
      from: 'issue' as const,
    };
    expect(isUnderOlderList(threadOn(anchor, { messages: [pulled] }), LIST)).toBe(false);
    expect(isUnderOlderList(threadOn({ ...anchor, page: draftPage('idea') }), LIST)).toBe(false);
    expect(isUnderOlderList(threadOn({ kind: 'screen', page: '/', offset: { x: 0, y: 0 } }), LIST)).toBe(false);
  });
});

describe('describedAnew', () => {
  it('takes the new description and the list as it is now, keeping where the pin sits', () => {
    expect(describedAnew(threadOn(anchor), now, LIST)).toEqual({ ...anchor, ...now });
  });

  it('marks it with the list named now and no more than that, whatever the page said', () => {
    const said = { ...now, leftOut: ['.balance', '.made-up'] };
    expect(describedAnew(threadOn(anchor), said, LIST)?.leftOut).toEqual(LIST);
  });

  it('refuses a description that does not leave out all that is named', () => {
    expect(describedAnew(threadOn(anchor), { ...now, leftOut: undefined }, LIST)).toBeNull();
    expect(describedAnew(threadOn(anchor), { ...now, leftOut: ['.other'] }, LIST)).toBeNull();
  });

  it('writes nothing where the stored record is already under the list', () => {
    expect(describedAnew(threadOn({ ...anchor, leftOut: LIST }), now, LIST)).toBeNull();
  });

  it('refuses another page, another tag and other words, and blocks turned back into text', () => {
    expect(describedAnew(threadOn(anchor), { ...now, page: '/other' }, LIST)).toBeNull();
    expect(describedAnew(threadOn(anchor), { ...now, html: '<p>Balance of Jane ██</p>' }, LIST)).toBeNull();
    expect(describedAnew(threadOn(anchor), { ...now, text: 'Balance of Mary ██' }, LIST)).toBeNull();
    expect(describedAnew(threadOn(anchor), { ...now, text: 'Balance' }, LIST)).toBeNull();
    const hidden = threadOn({ ...anchor, text: 'Balance of ████ $5' });
    expect(describedAnew(hidden, now, LIST)).toBeNull();
  });

  it('leaves an element that is itself private, or under a private part, as it was', () => {
    const masked = { ...now, text: '███████ ██ ████ ██', html: '<div class="card" data-canvas-masked="">███</div>' };
    expect(describedAnew(threadOn(anchor), masked, LIST)).toBeNull();
    expect(describedAnew(threadOn(anchor), { ...now, selector: 'div.ph-no-capture > div.card' }, LIST)).toBeNull();
  });
});
