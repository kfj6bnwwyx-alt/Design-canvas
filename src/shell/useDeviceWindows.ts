import { useEffect, useRef } from 'react';
import { deviceOf, type FrameModel } from '../model/board.ts';
import type { Inspectors } from './bridge.ts';
import { deviceChanges } from './deviceChanges.ts';

/**
 * Tells a page its window's height whenever its screen's device changes, by a switch or by undo and redo of one, so
 * window units are the device's however tall the screen is drawn.
 */
export function useDeviceWindows(inspectors: Pick<Inspectors, 'send'>, frames: FrameModel[] | undefined): void {
  const seen = useRef(new Map<string, string>());
  // biome-ignore lint/correctness/useExhaustiveDependencies: goes by the screens alone
  useEffect(() => {
    for (const frame of deviceChanges(seen.current, frames ?? []))
      inspectors.send(frame.id, { type: 'pin-window', height: deviceOf(frame).height });
  }, [frames]);
}
