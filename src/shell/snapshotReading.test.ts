import { describe, expect, it } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { carryOver, leftOnSnapshot, pinnable } from './snapshotReading.ts';

describe('pinnable', () => {
  it('adds the screens whose snapshot can be inspected to those whose page is connected', () => {
    expect(pinnable({ a: true, b: false }, { b: true, c: true })).toEqual({ a: true, b: true, c: true });
  });

  it('is the same object when a snapshot adds nothing', () => {
    const connected = { a: true };
    expect(pinnable(connected, {})).toBe(connected);
    expect(pinnable(connected, { a: true })).toBe(connected);
  });
});

describe('leftOnSnapshot', () => {
  const el = { id: 'e' } as ElementSnapshot;
  const picked = { kind: 'element' as const, frameId: 'a', el, snapshot: true };

  it('names the screen whose snapshot a selection was made on once that snapshot can no longer be inspected', () => {
    expect(leftOnSnapshot(picked, {})).toBe('a');
    expect(leftOnSnapshot(picked, { a: false })).toBe('a');
  });

  it('leaves a selection alone while its snapshot can be inspected, and one made on a live page', () => {
    expect(leftOnSnapshot(picked, { a: true })).toBeNull();
    expect(leftOnSnapshot({ ...picked, snapshot: undefined }, {})).toBeNull();
    expect(leftOnSnapshot({ kind: 'frame', id: 'a' }, {})).toBeNull();
    expect(leftOnSnapshot(null, {})).toBeNull();
  });
});

describe('carryOver', () => {
  const el = { id: 'e', selector: 'main > h1', text: 'Hello', html: '<h1>Hello</h1>' } as ElementSnapshot;

  it('asks the live page to select what was picked on the snapshot, by the anchor the pick recorded', () => {
    expect(carryOver({ kind: 'element', frameId: 'a', el, snapshot: true }, 'a')).toEqual({
      type: 'select-anchored',
      selector: 'main > h1',
      text: 'Hello',
      html: '<h1>Hello</h1>',
    });
  });

  it('asks for nothing for a pick on a live page, on another screen, or of anything but an element', () => {
    expect(carryOver({ kind: 'element', frameId: 'a', el }, 'a')).toBeNull();
    expect(carryOver({ kind: 'element', frameId: 'b', el, snapshot: true }, 'a')).toBeNull();
    expect(carryOver({ kind: 'frame', id: 'a' }, 'a')).toBeNull();
    expect(carryOver(null, 'a')).toBeNull();
  });
});
