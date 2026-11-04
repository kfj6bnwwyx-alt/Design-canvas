import { useEffect } from 'react';
import type { NamedThing } from '../shared/names.ts';
import type { Board } from './board.ts';
import { boardNotes } from './boardNotes.ts';
import type { Size } from './camera.ts';

const REPORT_DELAY = 300;

/** Post `body` to the server shortly after it last changed. */
function useReport(url: string, body: string | null) {
  useEffect(() => {
    if (!body) return;
    const t = setTimeout(() => {
      fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body }).catch(() => {});
    }, REPORT_DELAY);
    return () => clearTimeout(t);
  }, [url, body]);
}

/** Keep the server's copy of what Claude can ask about: names for resolve_name, notes and lines for get_board_notes. */
export function useBoardReports(board: Board | null, names: NamedThing[], sizes: Record<string, Size>) {
  useReport('/__canvas/api/names', JSON.stringify({ names }));
  // Moving things around doesn't change this text.
  useReport('/__canvas/api/board', board ? JSON.stringify(boardNotes(board, names, sizes)) : null);
}
