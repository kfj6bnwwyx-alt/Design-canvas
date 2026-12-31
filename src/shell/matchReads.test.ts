import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ShellMessage } from '../shared/protocol.ts';
import { askMatches, matchReads } from './matchReads.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const ref = { selector: '.a', at: '' };

/** What comes of a question whose page answers after so long. */
async function answeredAfter(ms: number, again?: (typeof ref)[]) {
  const send = vi.fn((_: string, msg: ShellMessage) => {
    if (msg.type !== 'read-matches') return;
    setTimeout(() => matchReads.answered({ type: 'matches-read', requestId: msg.requestId, matches: [] }), ms);
  });
  const asked = askMatches({ send }, 'f', again);
  await vi.advanceTimersByTimeAsync(10_000);
  return asked;
}

it('gives a page longer to measure its places than to say what is in them', async () => {
  expect(await answeredAfter(1400)).not.toBeNull();
  expect(await answeredAfter(1600)).toBeNull();
  expect(await answeredAfter(4900, [ref])).not.toBeNull();
  expect(await answeredAfter(5100, [ref])).toBeNull();
});
