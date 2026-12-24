// The words of Show similar in the panel.
import type { ScreenCount, Tally } from './similarCounts.ts';

const screensOf = (n: number): string => `${n} ${n === 1 ? 'screen' : 'screens'}`;

/** "25 on 10 screens", with a + where there may be more, and how many of them are variants. */
export function totalText({ total, variants, screens, atLeast }: Tally): string {
  if (total === 0) return atLeast ? 'None found' : 'None';
  const found = `${total}${atLeast ? '+' : ''} on ${screensOf(screens)}`;
  return variants ? `${found}, ${variants} ${variants === 1 ? 'variant' : 'variants'}` : found;
}

/** What is still to come, while anything is. */
export const waitingText = ({ waiting }: Tally): string | null =>
  waiting ? `Still counting ${screensOf(waiting)}…` : null;

/** One screen's count, short enough for its row. */
export function countText({ state, count, capped }: ScreenCount): string {
  if (state === 'counting') return '…';
  return count === null ? '?' : `${count}${capped ? '+' : ''}`;
}

/** What the row says on hover and to a screen reader, where its count isn't the whole of it. */
export function countTitle({ state, capped }: ScreenCount): string | undefined {
  if (state === 'counting') return 'Still counting';
  if (state === 'unknown') return 'This screen’s page didn’t say';
  return capped ? 'It stops counting here: there may be more' : undefined;
}
