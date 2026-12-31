import type { FrameModel } from '../model/board.ts';

/**
 * The screens whose device is other than it last was, whatever changed it: a switch, or undo and redo of one. `seen`
 * is each screen's device as last looked at, and is brought up to date. A screen seen for the first time is no change:
 * its page is told its window when its inspector says hello.
 */
export function deviceChanges(seen: Map<string, string>, frames: readonly FrameModel[]): FrameModel[] {
  const changed = frames.filter((f) => seen.has(f.id) && seen.get(f.id) !== f.device);
  seen.clear();
  for (const f of frames) seen.set(f.id, f.device);
  return changed;
}
