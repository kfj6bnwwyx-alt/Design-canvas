import { useCallback, useMemo } from 'react';
import type { FrameModel, Heading } from './board.ts';
import type { TrackingTable } from './fontTracking.ts';
import { gapsOverScreens } from './headingStand.ts';
import { headingYields, type Yields } from './headingYield.ts';
import type { ZoomSheets } from './zoomStyle.ts';

type Sheets = (z: number, tracking: TrackingTable | null, yields: readonly number[]) => ZoomSheets;

/**
 * How far each heading stands over a screen and which give way far out, worked out when the headings or screens change
 * and never during a zoom, and the zoom's rules
 * with them (useZoomStyle.ts).
 */
export function useHeadingYields(
  headings: Heading[] | undefined,
  frames: FrameModel[],
  sheets: Sheets,
): { gaps: Record<string, number>; yields: Yields; sheetsFor: (z: number, tracking: TrackingTable) => ZoomSheets } {
  const gaps = useMemo(() => gapsOverScreens(headings, frames), [headings, frames]);
  const yields = useMemo(() => headingYields(headings, gaps), [headings, gaps]);
  const sheetsFor = useCallback(
    (z: number, tracking: TrackingTable) => sheets(z, tracking, yields.zooms),
    [sheets, yields],
  );
  return { gaps, yields, sheetsFor };
}
