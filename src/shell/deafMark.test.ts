import { describe, expect, it } from 'vitest';
import { type DeafFacts, saysDeaf } from './deafMark.ts';

const deaf: DeafFacts = { deaf: true, connected: false, resting: false, snapshotShown: false, appUp: true };

describe('saysDeaf', () => {
  it('says so for a page that went quiet with the app up', () => expect(saysDeaf(deaf)).toBe(true));
  it('says nothing while it is still loading or was never deaf', () =>
    expect(saysDeaf({ ...deaf, deaf: false })).toBe(false));
  it('says nothing once it connects', () => expect(saysDeaf({ ...deaf, connected: true })).toBe(false));
  it('says nothing for a resting screen', () => expect(saysDeaf({ ...deaf, resting: true })).toBe(false));
  it('says nothing under a snapshot or with the app down', () => {
    expect(saysDeaf({ ...deaf, snapshotShown: true })).toBe(false);
    expect(saysDeaf({ ...deaf, appUp: false })).toBe(false);
  });
});
