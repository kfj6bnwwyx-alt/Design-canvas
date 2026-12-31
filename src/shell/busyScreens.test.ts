import { describe, expect, it } from 'vitest';
import { ctx, el, same } from '../model/editFixtures.ts';
import { recordChange } from '../model/edits.ts';
import type { Edit } from '../shared/edit.ts';
import { busyScreens, verifyingScreens } from './busyScreens.ts';

const tracked = () => recordChange([], el('a'), 'gap', same('0px', '4px'), same('0px', '4px'), ctx(), null, '', '');
const sentAs = (status: Edit['status']): Record<string, Edit> => {
  const [t] = tracked();
  return { [t.edit.id]: { ...t.edit, status } };
};
const checkIn = (frameId: string) => () => [{ frameId, expected: {} }];

describe('verifyingScreens', () => {
  it('is the screens an applied edit is checked in', () => {
    expect([...verifyingScreens(tracked(), sentAs('applied'), [], {}, checkIn('f1'))]).toEqual(['f1']);
  });
  it('is nothing for an edit not applied, or with no screen to check it in', () => {
    expect(verifyingScreens(tracked(), sentAs('pending'), [], {}, checkIn('f1')).size).toBe(0);
    expect(verifyingScreens(tracked(), sentAs('verified'), [], {}, checkIn('f1')).size).toBe(0);
    expect(verifyingScreens(tracked(), {}, [], {}, checkIn('f1')).size).toBe(0);
    expect(verifyingScreens(tracked(), sentAs('applied'), [], {}, () => null).size).toBe(0);
  });
});

describe('busyScreens', () => {
  it('counts a whole screen Claude is on, not an element in one', () => {
    expect([...busyScreens({ a: null, b: '.card' }, new Set())]).toEqual(['a']);
  });
  it('adds the screens an edit is checked in', () => {
    expect([...busyScreens({ a: null }, new Set(['b']))].sort()).toEqual(['a', 'b']);
    expect(busyScreens({}, new Set()).size).toBe(0);
  });
});
