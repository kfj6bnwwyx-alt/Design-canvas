import { describe, expect, it } from 'vitest';
import { askingFor, ReachStore, reachAnswered, reachCounts, reachStore } from './reachStore.ts';

const button = { name: 'Button', file: 'src/Button.tsx', line: 3 };

describe('what is known of an element’s component', () => {
  it('gives an edit the person’s choice, else what the edit had, else every one', () => {
    const store = new ReachStore();
    expect(store.reachOf({ id: 'a' })).toBeUndefined();
    store.note('a', button);
    expect(store.reachOf({ id: 'a' })?.reach).toBe('every');
    expect(store.reachOf({ id: 'a' }, 'one')?.reach).toBe('one');
    store.choose('a', 'every');
    expect(store.reachOf({ id: 'a' }, 'one')?.reach).toBe('every');
  });

  it('keeps where it is used when the component’s last line is learnt, and not when it is another component', () => {
    const store = new ReachStore();
    store.note('a', button);
    store.place('a', { usedIn: 'src/Home.tsx:4:7' });
    store.note('a', { ...button, end: 9 });
    expect(store.reachOf({ id: 'a' })).toEqual({ ...button, end: 9, usedIn: 'src/Home.tsx:4:7', reach: 'every' });
    store.note('a', { ...button, name: 'Link' });
    expect(store.reachOf({ id: 'a' })).not.toHaveProperty('usedIn');
  });

  /** What the switch takes an element for once a page says three of its component are side by side. */
  const answered = (written: number, more: Partial<Parameters<typeof askingFor>[1]> = {}) => {
    reachStore.note('row', null);
    reachStore.note('row', button);
    reachCounts.start('k', { file: button.file, from: 3, to: 9, users: ['src/Home.tsx'] });
    const usedIn = [{ file: 'src/Home.tsx', count: written }];
    askingFor('row', { usedIn, partial: false, countable: 'yes', ...more });
    reachAnswered('f', {
      type: 'reach-counted',
      requestId: reachCounts.ask()?.requestId ?? '',
      count: 3,
      unsure: true,
      capped: false,
      marked: true,
      settled: true,
      place: { usedIn: 'src/Home.tsx:4:7', together: 3 },
    });
    return reachStore.reachOf({ id: 'row' });
  };

  it('calls an element one of a list only where all the uses were read', () => {
    expect(answered(2)?.inList).toBe(true);
    expect(answered(3)?.inList).toBeUndefined();
    expect(answered(2, { partial: true })?.inList).toBeUndefined();
  });

  it('does not call it one of a list where not every instance can be told, but keeps the place it is used', () => {
    for (const countable of ['some', 'no'] as const) {
      const said = answered(1, { countable });
      expect(said?.inList).toBeUndefined();
      expect(said?.usedIn).toBe('src/Home.tsx:4:7');
    }
  });

  it('keeps what the page said of its count, unsure included', () => {
    answered(3);
    const standing = { now: Date.now(), appUp: true, isResting: () => false };
    expect(reachCounts.summary([{ id: 'f' }], standing)).toMatchObject({ count: 3, unsure: true, unmarked: false });
  });
});
