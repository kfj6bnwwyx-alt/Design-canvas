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

  it('calls an element one of a list only where all the uses were read', () => {
    const answer = (partial: boolean) => {
      reachStore.note('row', partial ? { ...button, name: 'Some' } : button);
      reachCounts.start(`k${partial}`, { file: button.file, from: 3, to: 9, users: ['src/Home.tsx'] });
      const requestId = reachCounts.ask()?.requestId ?? '';
      askingFor('row', 2, partial);
      reachAnswered('f', {
        type: 'reach-counted',
        requestId,
        count: 3,
        capped: false,
        marked: true,
        settled: true,
        place: { usedIn: 'src/Home.tsx:4:7', together: 3 },
      });
      return reachStore.reachOf({ id: 'row' })?.inList;
    };
    expect(answer(false)).toBe(true);
    expect(answer(true)).toBeUndefined();
  });
});
