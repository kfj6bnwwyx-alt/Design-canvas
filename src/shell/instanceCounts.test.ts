import { describe, expect, it } from 'vitest';
import type { InspectorMessage } from '../shared/protocol.ts';
import { InstanceCounts, ofCountable, onBoardText } from './instanceCounts.ts';
import { GIVE_UP } from './similarCounts.ts';

const of = { file: 'src/Card.tsx', from: 1, to: 9, users: ['src/App.tsx'] };
const frames = [{ id: 'a' }, { id: 'b' }];
const standing = { now: 100, appUp: true, isResting: () => false };
const found = (requestId: string, count: number, more: object = {}) =>
  ({
    type: 'instances-found',
    requestId,
    count,
    capped: false,
    marked: true,
    settled: true,
    ...more,
  }) as Extract<InspectorMessage, { type: 'instances-found' }>;

const started = () => {
  const counts = new InstanceCounts();
  counts.start('Card', of, 0);
  return { counts, id: counts.ask()?.requestId ?? '' };
};

describe('InstanceCounts', () => {
  it('asks for the component it was started for, outlined only when turned on', () => {
    const { counts, id } = started();
    expect(counts.ask()).toEqual({ ...of, requestId: id, outline: false });
    counts.setOutline(true);
    expect(counts.ask()).toMatchObject({ requestId: id, outline: true });
    expect(counts.outlined()).toBe(true);
    counts.stop();
    expect([counts.ask(), counts.key()]).toEqual([null, null]);
  });

  it('adds up the screens, names the first with one, and waits for those still to say', () => {
    const { counts, id } = started();
    expect(counts.summary(frames, standing)).toMatchObject({ count: 0, waiting: 2, first: null });
    counts.answered('b', found(id, 3));
    counts.answered('a', found('old', 9));
    expect(counts.summary(frames, standing)).toEqual({
      count: 3,
      screens: 1,
      waiting: 1,
      atLeast: false,
      unsure: false,
      unmarked: false,
      first: 'b',
      told: false,
      tells: false,
    });
  });

  it('cannot count where no page that answered has source marks', () => {
    const { counts, id } = started();
    counts.answered('a', found(id, 0, { marked: false }));
    expect(counts.summary(frames, standing).unmarked).toBe(false);
    counts.answered('b', found(id, 0, { marked: false }));
    expect(counts.summary(frames, standing).unmarked).toBe(true);
    counts.answered('b', found(id, 0));
    expect(counts.summary(frames, standing).unmarked).toBe(false);
  });

  it('says at least where a screen could not be counted, and gives up on one that never answers', () => {
    const { counts, id } = started();
    counts.answered('a', found(id, 1, { unsure: true }));
    expect(counts.summary(frames, { ...standing, now: GIVE_UP + 1 })).toMatchObject({
      waiting: 0,
      atLeast: true,
      unsure: true,
    });
  });

  it('wants a screen woken until it says, and holds it live until then', () => {
    const { counts, id } = started();
    expect(counts.wants('a')).toBe(true);
    counts.woke('a', 0);
    expect([counts.wants('a'), counts.holds('a', 1)]).toEqual([false, true]);
    counts.answered('a', found(id, 1));
    expect(counts.holds('a', 1)).toBe(false);
  });

  it('says there may be more where a screen that answered has no marks', () => {
    const { counts, id } = started();
    counts.answered('a', found(id, 0));
    counts.answered('b', found(id, 0, { marked: false }));
    const none = counts.summary(frames, standing);
    expect([none.atLeast, onBoardText(none)]).toEqual([true, 'None found so far']);
    counts.answered('a', found(id, 2));
    expect(onBoardText(counts.summary(frames, standing))).toBe('At least 2 on 1 screen');
  });

  it('while they are outlined, wakes a screen that has some once, and keeps it live', () => {
    const { counts, id } = started();
    counts.woke('a', 0);
    counts.answered('a', found(id, 2));
    counts.answered('b', found(id, 0));
    expect([counts.wants('a'), counts.keeps('a')]).toEqual([false, false]);
    counts.setOutline(true);
    expect([counts.wants('a'), counts.wants('b')]).toEqual([true, false]);
    // It isn't one still to say its count, so it takes no other's turn.
    expect([counts.keeps('a'), counts.keeps('b'), counts.holds('a', 1)]).toEqual([true, false, false]);
    counts.woke('a', 1);
    expect([counts.wants('a'), counts.keeps('a')]).toEqual([false, true]);
    counts.setOutline(false);
    expect([counts.wants('a'), counts.keeps('a')]).toEqual([false, false]);
  });

  it('goes on waiting for a screen that was woken as the outlines come on', () => {
    const { counts } = started();
    counts.woke('a', 5);
    counts.setOutline(true);
    expect([counts.holds('a', 6), counts.wants('a')]).toEqual([true, false]);
  });

  it('waits for nothing while nothing is counted', () => {
    const resting = { ...standing, isResting: () => true };
    expect(new InstanceCounts().summary(frames, resting).waiting).toBe(0);
  });
});

describe('what a page’s own build tells', () => {
  const said = (countable: 'yes' | 'some' | 'no', a: object, b?: object) => {
    const counts = new InstanceCounts();
    counts.start('Card', of, 0);
    const id = counts.ask()?.requestId ?? '';
    counts.answered('a', found(id, 2, a));
    if (b) counts.answered('b', found(id, 1, b));
    return onBoardText(ofCountable(counts.summary(frames, standing), countable));
  };

  it('counts one whose own elements could not, and all of one they sometimes could', () => {
    for (const countable of ['yes', 'some', 'no'] as const)
      expect(said(countable, { told: true }, { told: true }), countable).toBe('3 on 2 screens');
    expect(said('no', { told: true, unsure: true }, { told: true })).toBe('About 3 on 2 screens');
    expect(said('no', { told: true })).toBe('2 on 1 screen so far');
  });

  it('may be short where one page doesn’t know the component, or has no such build', () => {
    for (const other of [{ told: false }, {}]) {
      expect(said('no', { told: true }, other)).toBe('At least 3 on 2 screens');
      expect(said('some', { told: true }, other)).toBe('At least 3 on 2 screens');
      expect(said('yes', { told: true }, other)).toBe('3 on 2 screens');
    }
    expect(said('no', {}, {})).toBe('The canvas can’t count these here');
  });

  it('is waited for quietly: with no build known to tell, one screen is woken and no more', () => {
    const counts = new InstanceCounts();
    const begin = () => {
      counts.start('Card', of, 0, true);
      return counts.ask()?.requestId ?? '';
    };
    const resting = { ...standing, isResting: () => true };
    const id = begin();
    expect([counts.wants('a'), counts.wants('b')]).toEqual([true, true]);
    counts.woke('a', 0);
    expect(counts.wants('b')).toBe(false);
    counts.answered('a', found(id, 0));
    expect(counts.wants('b')).toBe(false);
    expect(counts.summary(frames, { ...resting, now: GIVE_UP + 1 }).waiting).toBe(0);
    // Once a page has told of one, they are all asked, of the next component too.
    counts.answered('a', found(id, 0, { told: false }));
    expect(counts.wants('b')).toBe(true);
    begin();
    counts.woke('a', 0);
    expect(counts.wants('b')).toBe(true);
    expect(onBoardText(ofCountable(counts.summary(frames, standing), 'no'))).toBe('Counting…');
  });
});

describe('ofCountable', () => {
  const on = {
    count: 0,
    screens: 0,
    waiting: 0,
    atLeast: false,
    unsure: false,
    unmarked: false,
    first: null,
    told: false,
    tells: false,
  };
  it('never says none of a component whose instances can’t be told, nor that it is all of one with several forms', () => {
    expect(onBoardText(ofCountable(on, 'no'))).toBe('The canvas can’t count these here');
    expect(onBoardText(ofCountable(on, 'some'))).toBe('None found so far');
    expect(onBoardText(ofCountable({ ...on, count: 2, screens: 1 }, 'some'))).toBe('At least 2 on 1 screen');
    expect(ofCountable(on, 'yes')).toBe(on);
  });
});

describe('onBoardText', () => {
  const sum = {
    count: 9,
    screens: 4,
    waiting: 0,
    atLeast: false,
    unsure: false,
    unmarked: false,
    first: 'a',
    told: false,
    tells: false,
  };
  it('says the count and screens, how certain, and what is still coming', () => {
    expect(onBoardText(sum)).toBe('9 on 4 screens');
    expect(onBoardText({ ...sum, count: 1, screens: 1, atLeast: true })).toBe('At least 1 on 1 screen');
    expect(onBoardText({ ...sum, unsure: true })).toBe('About 9 on 4 screens');
    expect(onBoardText({ ...sum, waiting: 2 })).toBe('9 on 4 screens so far');
    expect(onBoardText({ ...sum, count: 0, screens: 0, waiting: 2 })).toBe('Counting…');
    expect(onBoardText({ ...sum, count: 0, screens: 0 })).toBe('None on the board');
    expect(onBoardText({ ...sum, unmarked: true })).toBe('The canvas can’t count these here');
  });
});
