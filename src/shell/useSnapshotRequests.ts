import type { ShellOutcome } from '../shared/outcome.ts';
import { answerWith } from './proposals.ts';
import { restingScreens } from './restingScreens.ts';
import { parseSnapshotRequest, screensToAsk } from './snapshotRequests.ts';
import { snapshotStore } from './snapshotStore.ts';
import type { BoardApi } from './useBoard.ts';
import { useClaimedEvent } from './useClaimedEvent.ts';
import { useLatest } from './useLatest.ts';

interface Options {
  boards: Pick<BoardApi, 'board' | 'sizes'>;
  /** Which screens' inspectors answer. */
  connected: Record<string, boolean>;
}

/** Claude asking for a fresh snapshot of a page: a live screen of it takes one now, so `as_seen` isn't minutes old. */
export function useSnapshotRequests(options: Options): void {
  const latest = useLatest(options);
  useClaimedEvent('snapshot-now', (data) => {
    const request = parseSnapshotRequest(data);
    if (request) answerWith(data, take(request, latest.current));
  });
}

async function take(request: NonNullable<ReturnType<typeof parseSnapshotRequest>>, o: Options): Promise<ShellOutcome> {
  const frames = o.boards.board?.frames ?? [];
  const ids = screensToAsk(
    frames,
    o.boards.sizes,
    request,
    (id) => !!o.connected[id] && !restingScreens.showsSnapshot(id),
  );
  for (const id of ids) if (await snapshotStore.takeNow(id)) return {};
  return { error: 'No live screen of that page could give one.' };
}
