// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { instanceCounts } from './instanceCounts.ts';
import type { Facts } from './restingCandidates.ts';
import { keepingCounted } from './useResting.ts';

const facts = (resting: string[] = []) =>
  ({
    frames: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    needsPage: new Set(['c']),
    resting: (id: string) => resting.includes(id),
  }) as unknown as Facts;
const kept = (resting?: string[]) => [...keepingCounted(facts(resting), 0).needsPage].sort();

/** Counting begun, with some said to be in one screen and none in another. */
function count(): void {
  instanceCounts.start('Card', { file: 'src/Card.tsx', from: 1, to: 9, users: [] }, 0);
  const said = { type: 'instances-found', requestId: instanceCounts.ask()?.requestId ?? '', capped: false } as const;
  const found = { ...said, unsure: false, marked: true, settled: true };
  instanceCounts.answered('a', { ...found, count: 2 });
  instanceCounts.answered('b', { ...found, count: 0 });
}

afterEach(() => instanceCounts.stop());

describe('keepingCounted', () => {
  it('keeps a live screen with some outlined, and leaves one at rest to be woken in its turn', () => {
    count();
    expect(kept()).toEqual(['c']);
    instanceCounts.setOutline(true);
    expect(kept()).toEqual(['a', 'c']);
    expect(kept(['a'])).toEqual(['c']);
    instanceCounts.setOutline(false);
    expect(kept()).toEqual(['c']);
  });
});
