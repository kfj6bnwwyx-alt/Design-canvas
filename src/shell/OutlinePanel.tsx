import { useEffect } from 'react';
import { CloseIcon } from './icons.tsx';
import { BoardList, type OutlineBodyProps, useBoardList } from './OutlineBody.tsx';
import './Outline.css';

/**
 * The published viewer's outline, floating over the board's left edge so the board is neither moved nor resized. The
 * canvas lists the same in its right panel.
 */
export function OutlinePanel(props: OutlineBodyProps) {
  const { entries, onClose } = props;
  const board = useBoardList(props);

  // Opened to type in.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only as it opens
  useEffect(() => {
    board.field.current?.focus();
  }, []);

  return (
    <section className="outline" id="outline" aria-label="Outline" onKeyDown={board.onKeyDown}>
      <header className="outline-head">
        <h2>Outline</h2>
        <span className="outline-count" aria-hidden="true">
          {board.query.trim() ? `${board.shown.length} of ${entries.length}` : entries.length}
        </span>
        <button type="button" className="icon" onClick={onClose} aria-label="Close the outline" title="Close  Esc">
          <CloseIcon />
        </button>
      </header>
      <BoardList {...props} board={board} />
    </section>
  );
}
