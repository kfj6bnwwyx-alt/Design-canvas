import { useCallback, useMemo } from 'react';
import type { Board } from '../model/board.ts';
import { type Stands, standsOf } from '../model/headingStand.ts';
import { headingYields, type Yields } from '../model/headingYield.ts';
import type { TrackingTable } from './fontTracking.ts';
import type { ZoomSheets } from './zoomStyle.ts';

type Sheets = (z: number, tracking: TrackingTable | null, yields: readonly number[]) => ZoomSheets;

/**
 * How each heading stands among the screens, notes and documents, and which give way far out, worked out when the board
 * changes and never during a zoom, and the zoom's rules with them (useZoomStyle.ts).
 */
export function useHeadingYields(
  { headings, frames, notes, docs }: Pick<Board, 'headings' | 'frames' | 'notes' | 'docs'>,
  sheets: Sheets,
): { stands: Stands; yields: Yields; sheetsFor: (z: number, tracking: TrackingTable) => ZoomSheets } {
  const stands = useMemo(() => standsOf({ headings, frames, notes, docs }), [headings, frames, notes, docs]);
  const yields = useMemo(() => headingYields(headings, stands), [headings, stands]);
  const sheetsFor = useCallback(
    (z: number, tracking: TrackingTable) => sheets(z, tracking, yields.zooms),
    [sheets, yields],
  );
  return { stands, yields, sheetsFor };
}
