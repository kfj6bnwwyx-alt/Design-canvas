import { describe, expect, it } from 'vitest';
import type { InspectorMessage } from '../shared/protocol.ts';
import { InstanceCounts, onBoardText } from './instanceCounts.ts';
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
});

describe('onBoardText', () => {
  const sum = { count: 9, screens: 4, waiting: 0, atLeast: false, unsure: false, unmarked: false, first: 'a' };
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
