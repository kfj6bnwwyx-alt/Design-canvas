import { useCallback, useMemo } from 'react';
import type { Heading } from './board.ts';
import type { TrackingTable } from './fontTracking.ts';
import { headingYields, type Yields } from './headingYield.ts';
import type { ZoomSheets } from './zoomStyle.ts';

type Sheets = (z: number, tracking: TrackingTable | null, yields: readonly number[]) => ZoomSheets;

/**
 * Which headings give way far out, worked out when the headings change and never during a zoom, and the zoom's rules
 * with them (useZoomStyle.ts).
 */
export function useHeadingYields(
  headings: Heading[] | undefined,
  sheets: Sheets,
): { yields: Yields; sheetsFor: (z: number, tracking: TrackingTable) => ZoomSheets } {
  const yields = useMemo(() => headingYields(headings), [headings]);
  const sheetsFor = useCallback(
    (z: number, tracking: TrackingTable) => sheets(z, tracking, yields.zooms),
    [sheets, yields],
  );
  return { yields, sheetsFor };
}
