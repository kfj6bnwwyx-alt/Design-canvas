import { describe, expect, it } from 'vitest';
import type { TrackedEdit } from '../model/edits.ts';
import { VerifiedClock } from './verifiedClock.ts';

const edit = (id: string) => ({ edit: { id } }) as unknown as TrackedEdit;

describe('VerifiedClock', () => {
  it('notes when an edit was first seen verified, and keeps that time', () => {
    let now = 100;
    const clock = new VerifiedClock(() => now);
    const a = edit('a');
    clock.note([a], () => true);
    now = 500;
    clock.note([a], () => true);
    expect(clock.at(a)).toBe(100);
  });

  it('knows nothing of an edit that is not verified, and starts over when it is verified again', () => {
    let now = 100;
    const clock = new VerifiedClock(() => now);
    const a = edit('a');
    clock.note([a], () => false);
    expect(clock.at(a)).toBeNull();
    clock.note([a], () => true);
    now = 300;
    clock.note([a], () => false);
    expect(clock.at(a)).toBeNull();
    now = 400;
    clock.note([a], () => true);
    expect(clock.at(a)).toBe(400);
  });

  it('says which edits were newly verified, once', () => {
    const clock = new VerifiedClock(() => 1);
    const a = edit('a');
    expect(clock.note([a], () => true)).toEqual([a]);
    expect(clock.note([a], () => true)).toEqual([]);
  });

  it('forgets an edit that is gone', () => {
    const clock = new VerifiedClock(() => 1);
    const a = edit('a');
    clock.note([a], () => true);
    clock.note([], () => true);
    expect(clock.at(a)).toBeNull();
  });
});
