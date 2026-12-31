import type { FrameModel } from '../model/board.ts';

/**
 * The screens whose animated size is for a device they no longer have: a switch of device that was undone, or changed
 * by anything but the switch itself. `heading` is the device each screen's animation was started for. Their animated
 * size is dropped, so the screen is its device's width again.
 */
export function outdatedSprings(frames: readonly FrameModel[], heading: ReadonlyMap<string, string>): string[] {
  const out: string[] = [];
  for (const frame of frames) {
    const device = heading.get(frame.id);
    if (device !== undefined && device !== frame.device) out.push(frame.id);
  }
  return out;
}
