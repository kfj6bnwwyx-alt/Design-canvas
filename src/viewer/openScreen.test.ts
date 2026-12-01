import { describe, expect, it } from 'vitest';
import { canOpen, openAfterAsking, openAfterPress } from './openScreen.ts';

const live = { kind: 'live', url: 'https://example.com/' } as const;
const image = { kind: 'image', file: 'shots/a.png', capturedAt: '2026-12-01', width: 10, height: 10 } as const;

describe('open screen', () => {
  it('opens live and draft screens only', () => {
    expect(canOpen(live)).toBe(true);
    expect(canOpen({ kind: 'draft', file: 'drafts/a.html' })).toBe(true);
    expect(canOpen(image)).toBe(false);
    expect(canOpen({ kind: 'none', why: 'x' })).toBe(false);
    expect(canOpen(undefined)).toBe(false);
  });

  it('opens one at a time: asking for another takes over', () => {
    expect(openAfterAsking(null, 'a', live)).toBe('a');
    expect(openAfterAsking('a', 'b', live)).toBe('b');
  });

  it('leaves what is open alone when the asked one has nothing to use', () => {
    expect(openAfterAsking('a', 'b', image)).toBe('a');
  });

  it('closes on a press outside, and stays for a press inside', () => {
    expect(openAfterPress('a', null)).toBeNull();
    expect(openAfterPress('a', 'b')).toBeNull();
    expect(openAfterPress('a', 'a')).toBe('a');
    expect(openAfterPress(null, 'a')).toBeNull();
  });
});
