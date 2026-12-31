// What looking at the places of a new component (movedRun.ts) does to the board's screens.

import type { FrameModel } from '../model/board.ts';
import { nameTaken } from '../shared/makeComponent.ts';
import type { Inspectors } from './bridge.ts';
import { codeChanges } from './codeChanges.ts';
import { askNames } from './componentsAsk.ts';
import { askMatches } from './matchReads.ts';
import type { MovedRow } from './movedCheck.ts';
import type { CheckDoors } from './movedRun.ts';
import { restingScreens } from './restingScreens.ts';
import { screenUse } from './screenUse.ts';
import { styleChanges } from './styleChanges.ts';
import type { OutlineApi } from './useOutline.ts';

type Send = Pick<Inspectors, 'send'>;

/** What a screen is as big as: its device, whose width its page is laid out at, and a height of its own. */
const sizeOf = (frame: FrameModel | undefined): string | null =>
  frame ? `${frame.device} ${frame.height ?? ''}`.trim() : null;

/** Whether there is a component of a name now, or null: not all the project's code may have been read. */
async function isMade(name: string): Promise<boolean | null> {
  const known = await askNames();
  if (!known) return null;
  return nameTaken(name, known.names) !== null || (known.complete ? false : null);
}

/** Whether a change to the project's code is heard of here, and shows. */
export const hearsCode = ({ deployed, codeHeard }: { deployed: boolean; codeHeard: boolean }) =>
  deployed ? 'deployed' : codeHeard ? 'yes' : 'no';

/** `frames` is asked each time: the board goes on changing while Claude works. */
export const checkDoors = (
  inspectors: Send,
  frames: () => readonly FrameModel[],
  hears: CheckDoors['hears'],
): CheckDoors => ({
  now: () => Date.now(),
  read: async (frameId, refs) => (await askMatches(inspectors, frameId, refs))?.matches ?? null,
  sizeOf: (frameId) => sizeOf(frames().find((f) => f.id === frameId)),
  hears,
  isMade,
  lastChange: () => codeChanges.lastAt(),
  changedBetween: (since, until) => codeChanges.changedBetween(since, until),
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
export function goToMoved(
  row: Pick<MovedRow, 'frameId' | 'now'>,
  outline: Pick<OutlineApi, 'entries' | 'pick'>,
  inspectors: Send,
): void {
  const entry = outline.entries.find((e) => e.kind === 'screen' && e.id === row.frameId);
  if (entry) outline.pick(entry);
  const { now, frameId } = row;
  if (now === null) return;
  void restingScreens
    .whenLive(frameId)
    .then(() => inspectors.send(frameId, { type: 'select-anchored', selector: now, text: '', html: '' }));
}
