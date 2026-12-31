import { useEffect } from 'react';
import type { FrameModel } from '../model/board.ts';
import type { TrackedEdit } from '../model/edits.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import type { HeldChecks } from './heldChecks.ts';
import { type Check, showingFrames } from './verify.ts';

/** How often the screens are asked whether an element the check lost is back, in ms. */
const LOOK_EVERY = 2000;

type Measure = (
  frameId: string,
  t: TrackedEdit,
  want: Check['expected'],
) => Promise<Extract<InspectorMessage, { type: 'measured' }> | null>;

interface Shows {
  frames: FrameModel[];
  connected: Record<string, boolean>;
}

/** Whether every screen showing the edit has its element now. */
async function backIn(t: TrackedEdit, { frames, connected }: Shows, measure: Measure): Promise<boolean> {
  const showing = showingFrames(t, frames, connected);
  for (const f of showing) if (!(await measure(f.id, t, {}))?.found) return false;
  return showing.length > 0;
}

/** While an applied edit is held because its element was gone, look for it, and let it be checked once it's there. */
export function useHeldLooks(
  edits: readonly TrackedEdit[],
  held: HeldChecks,
  shows: { current: Shows },
  measure: Measure,
  released: () => void,
): void {
  const waiting = edits.some((t) => held.missing(t.edit.id));
  // biome-ignore lint/correctness/useExhaustiveDependencies: the timer reads the latest through refs
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      for (const t of edits.filter((e) => held.missing(e.edit.id))) {
        backIn(t, shows.current, measure).then((back) => {
          if (!back) return;
          held.found(t.edit.id);
          released();
        });
      }
    }, LOOK_EVERY);
    return () => clearInterval(timer);
  }, [waiting, edits]);
}
