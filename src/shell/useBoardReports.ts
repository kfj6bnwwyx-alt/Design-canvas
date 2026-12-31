import { useEffect, useMemo } from 'react';
import type { Board } from '../model/board.ts';
import { boardNotes } from '../model/boardNotes.ts';
import type { Size } from '../model/viewport.ts';
import type { DocInfo } from '../shared/docs.ts';
import type { NamedThing } from '../shared/names.ts';
import { withHeights } from './names.ts';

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

/** The documents' titles by file name, for Claude to read them by. */
export const docTitles = (docs: Record<string, DocInfo>): Record<string, string> =>
  Object.fromEntries(Object.values(docs).map((d) => [d.slug, d.title]));

/**
 * Keep the server's copy of what Claude can ask about: names for resolve_name, and notes, documents (by title) and
 * lines for get_board_notes.
 */
export function useBoardReports(
  board: Board | null,
  names: NamedThing[],
  sizes: Record<string, Size>,
  docs: Record<string, DocInfo>,
) {
  const named = useMemo(
    () => JSON.stringify({ names: withHeights(names, board?.frames ?? [], sizes) }),
    [names, board, sizes],
  );
  useReport('/__canvas/api/names', named);
  const titles = useMemo(() => docTitles(docs), [docs]);
  // Moving things around doesn't change this text.
  useReport('/__canvas/api/board', board ? JSON.stringify(boardNotes(board, names, sizes, titles)) : null);
}
