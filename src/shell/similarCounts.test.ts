import { describe, expect, it } from 'vitest';
import { type EditPages, editPagesFor } from '../model/editPages.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import type { ElementSelection } from './selection.ts';
import { GIVE_UP, reachOf, type ScreenCount, SimilarCounts, type Subject, tally } from './similarCounts.ts';
import { totalText } from './similarText.ts';

const like = { tag: 'article', classes: ['card'], loose: [], own: ['card'], shape: 'h2' };
const selected = (likeness: typeof like | undefined = like) =>
  ({
    kind: 'element',
    frameId: 'a',
    el: { id: 'x-1', page: '/', selector: '.card', likeness },
  }) as unknown as ElementSelection;
const found = (requestId: string, count: number, settled = true) =>
  ({ type: 'similar-found', requestId, count, capped: false, settled }) as Extract<
    InspectorMessage,
    { type: 'similar-found' }
  >;
const standing = { now: 100, appUp: true, isResting: () => false };

const started = () => {
  const counts = new SimilarCounts();
  counts.start(selected(), 0);
  return { counts, id: counts.ask()?.requestId ?? '' };
};

describe('SimilarCounts', () => {
  it('asks with the description of the selected element, and not for one with none', () => {
    const { counts } = started();
    expect(counts.ask()?.likeness).toBe(like);
    expect(counts.subject()).toMatchObject({ elementId: 'x-1', frameId: 'a' });
    const none = new SimilarCounts();
    const bare = selected();
    none.start({ ...bare, el: { ...bare.el, likeness: undefined } });
    expect(none.ask()).toBeNull();
  });

  it('hears only answers to what it is asking now', () => {
    const { counts, id } = started();
    counts.answered('a', found(id, 2), false);
    expect(counts.count('a', standing)).toMatchObject({ state: 'counted', count: 2 });
    counts.start(selected(), 0);
    counts.answered('a', found(id, 9), false);
    expect(counts.count('a', standing)).toMatchObject({ state: 'counting', count: null });
    counts.stop();
    counts.answered('a', found(id, 9), false);
    expect(counts.ask()).toBeNull();
  });

  it('is still counting while a page is arriving, and takes what it said once it has had its time', () => {
    const { counts, id } = started();
    counts.answered('a', found(id, 1, false), false);
    expect(counts.count('a', standing)).toMatchObject({ state: 'counting', count: 1 });
    expect(counts.count('a', { ...standing, now: GIVE_UP })).toMatchObject({ state: 'counted', count: 1 });
    expect(counts.count('b', { ...standing, now: GIVE_UP })).toMatchObject({ state: 'unknown', count: null });
  });

  it('waits for a screen at rest as long as it takes to be woken, holds it until it answers, and lets it go', () => {
    const { counts, id } = started();
    const resting = { now: GIVE_UP * 5, appUp: true, isResting: () => true };
    expect(counts.count('r', resting).state).toBe('counting');
    expect(counts.wants('r')).toBe(true);
    counts.woke('r', resting.now);
    expect(counts.wants('r')).toBe(false);
    expect(counts.holds('r', resting.now + 1)).toBe(true);
    // One whose page never comes isn't held for good.
    expect(counts.holds('r', resting.now + GIVE_UP)).toBe(false);
    counts.answered('r', found(id, 4), false);
    expect(counts.holds('r', resting.now + 1)).toBe(false);
    // At rest again, its count stands.
    expect(counts.count('r', resting)).toMatchObject({ state: 'counted', count: 4 });
  });

  it("goes by a screen's snapshot only when there is no page to ask", () => {
    const { counts, id } = started();
    counts.answered('r', found(id, 3), true);
    const resting = { ...standing, isResting: () => true };
    expect(counts.count('r', resting).state).toBe('counting');
    expect(counts.wants('r')).toBe(true);
    expect(counts.count('r', { ...resting, appUp: false })).toMatchObject({ state: 'counted', count: 3 });
  });
});

describe('taking a match out', () => {
  const frames = [
    { id: 'a', path: '/p' },
    { id: 'b', path: '/q' },
  ];
  const gone = { page: '/p', selector: 'main > article' };

  it('asks again with it left out, and only that page’s screens lose their count', () => {
    const { counts, id: requestId } = started();
    counts.answered('a', found(requestId, 2), false);
    counts.answered('b', found(requestId, 3), false);
    counts.takeOut(gone, frames);
    expect(counts.ask()?.except).toEqual([gone]);
    expect(counts.takenOut()).toBe(1);
    expect(counts.count('a', standing).count).toBeNull();
    expect(counts.count('b', standing).count).toBe(3);
  });

  it('stays out the next time the same thing is looked for, until put back', () => {
    const { counts } = started();
    counts.takeOut(gone, frames);
    counts.stop();
    counts.start(selected(), 0);
    expect(counts.ask()?.except).toEqual([gone]);
    counts.putBack(frames);
    expect(counts.ask()?.except).toBeUndefined();
  });

  it('is put back one at a time, and as it was before', () => {
    const { counts } = started();
    const other = { ...gone, selector: 'li:nth-of-type(9)' };
    counts.takeOut(gone, frames);
    const restore = counts.remember();
    counts.takeOut(other, frames);
    counts.takeOut(other, frames);
    expect(counts.out()).toEqual([gone, other]);
    counts.putBack(frames, gone);
    expect(counts.out()).toEqual([other]);
    restore(frames);
    expect(counts.ask()?.except).toEqual([gone]);
    // Once it is off, too: it is what the next look at the same thing starts from.
    counts.takeOut(other, frames);
    counts.stop();
    restore(frames);
    counts.start(selected(), 0);
    expect(counts.ask()?.except).toEqual([gone]);
  });

  it('is asked again only of the screens of the page it is on', () => {
    const { counts, id: requestId } = started();
    counts.takeOut(gone, frames);
    counts.answered('a', found(requestId, 2), false);
    counts.answered('b', found(requestId, 3), false);
    counts.putBack(frames, gone);
    expect(counts.count('a', standing).count).toBeNull();
    expect(counts.count('b', standing).count).toBe(3);
  });
});

const row = (frameId: string, count: number | null, extra: Partial<ScreenCount> = {}): ScreenCount => ({
  frameId,
  state: 'counted',
  count,
  capped: false,
  ...extra,
});

describe('tally', () => {
  it('adds up the screens, and says what is still to come and when there may be more', () => {
    expect(tally([row('a', 2), row('b', 0), row('c', 1, { state: 'counting' })])).toEqual({
      total: 3,
      screens: 2,
      atLeast: false,
      waiting: 1,
    });
    expect(tally([row('a', 200, { capped: true })]).atLeast).toBe(true);
    expect(tally([row('a', null, { state: 'unknown' })]).atLeast).toBe(true);
  });
});

describe('reachOf', () => {
  const subject: Subject = { elementId: 'x', frameId: 'a', page: '/', selector: '.card' };
  const frames = [
    { id: 'a', path: '/' },
    { id: 'b', path: '/#top' },
    { id: 'c', path: '/more' },
  ];

  it('counts the element itself and each page once, however many screens show it', () => {
    expect(reachOf(subject, [row('a', 2), row('b', 3), row('c', 2)], frames)).toEqual({ count: 5, screens: 3 });
  });

  it('counts a param route once, by the address that shows most, unless it is kept apart', () => {
    const orders = [
      { id: 'a', path: '/orders/1' },
      { id: 'b', path: '/orders/2' },
      { id: 'c', path: '/more' },
    ];
    const counts = [row('a', 1), row('b', 3), row('c', 2)];
    const known = { paths: [], patterns: ['/orders/:id'] };
    const at = (pages?: EditPages) => reachOf({ ...subject, page: '/orders/1' }, counts, orders, pages);
    expect(at(editPagesFor(known))).toEqual({ count: 5, screens: 3 });
    expect(at(editPagesFor({ ...known, apart: ['/orders/:id'] }))).toEqual({ count: 7, screens: 3 });
    expect(at()).toEqual({ count: 7, screens: 3 });
  });

  it('is one for an element with none like it, though its page is on the board twice', () => {
    expect(reachOf(subject, [row('a', 0), row('b', 1), row('c', 0)], frames)).toEqual({ count: 1, screens: 2 });
  });

  it('says there may be more while a screen is still to answer', () => {
    const counts = [row('a', 1), row('c', null, { state: 'counting' })];
    expect(reachOf(subject, counts, frames)).toEqual({ count: 2, screens: 1, atLeast: true });
  });

  it('says there may be more when a screen was not counted', () => {
    expect(reachOf(subject, [row('a', 1), row('c', null, { state: 'unknown' })], frames)).toEqual({
      count: 2,
      screens: 1,
      atLeast: true,
    });
  });
});

describe('variants', () => {
  it('are added up across screens and said with the total', () => {
    const one = { state: 'counted' as const, capped: false };
    const counts = [
      { frameId: 'f_one', count: 2, variants: 1, ...one },
      { frameId: 'f_two', count: 1, ...one },
    ];
    expect(tally(counts)).toMatchObject({ total: 3, variants: 1 });
    expect(totalText(tally(counts))).toBe('3 on 2 screens, 1 variant');
    const frames = [
      { id: 'f_one', path: '/a' },
      { id: 'f_two', path: '/b' },
    ];
    expect(reachOf({ elementId: 'e', frameId: 'f_one', page: '/a', selector: 'a' }, counts, frames)).toEqual({
      count: 4,
      variants: 1,
      screens: 2,
    });
  });
});
