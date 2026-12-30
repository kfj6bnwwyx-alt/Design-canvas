// What looking at the places of a new component (movedRun.ts) does to the board's screens.

import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { codeChanges } from './codeChanges.ts';
import { askMatches } from './matchReads.ts';
import type { MovedRow } from './movedCheck.ts';
import type { CheckDoors } from './movedRun.ts';
import { restingScreens } from './restingScreens.ts';
import { screenUse } from './screenUse.ts';
import { styleChanges } from './styleChanges.ts';
import type { OutlineApi } from './useOutline.ts';

type Send = Pick<Inspectors, 'send'>;

/** `frames` is asked each time: the board goes on changing while Claude works. */
export const checkDoors = (inspectors: Send, frames: () => readonly FrameModel[]): CheckDoors => ({
  now: () => Date.now(),
  read: async (frameId, refs) => (await askMatches(inspectors, frameId, refs))?.matches ?? null,
  has: (frameId) => frames().some((f) => f.id === frameId),
  lastChange: () => codeChanges.lastAt(),
  hasCode: (frameId, changedAt) =>
    (restingScreens.loadedAt(frameId) ?? 0) > changedAt ||
    codeChanges.tookUpdate(styleChanges.scriptAt(frameId), changedAt),
  wake: (frameId) => restingScreens.whenLive(frameId),
  refresh: (frameIds) =>
    styleChanges.refresh(frameIds, (frameId, requestId) =>
      inspectors.send(frameId, { type: 'check-styles', requestId }),
    ),
  inUse: screenUse.isIn,
  reload: (frameId) => inspectors.send(frameId, { type: 'reload' }),
});

/** Bring a place that looks different into view, and select it where something surely finds it. */
export function goToMoved(row: MovedRow, outline: Pick<OutlineApi, 'entries' | 'pick'>, inspectors: Send): void {
  const entry = outline.entries.find((e) => e.kind === 'screen' && e.id === row.frameId);
  if (entry) outline.pick(entry);
  const { now, frameId } = row;
  if (now === null) return;
  void restingScreens
    .whenLive(frameId)
    .then(() => inspectors.send(frameId, { type: 'select-anchored', selector: now, text: '', html: '' }));
}
