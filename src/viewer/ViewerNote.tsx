import { memo, useEffect, useRef } from 'react';
import { NOTE_ANGLE, NOTE_SIZE, type Note } from '../shell/board.ts';

interface Props {
  note: Note;
  /** The note's height as its text makes it, for the lines that end at its edge. */
  onHeight: (id: string, height: number) => void;
}

/** A note, as the canvas draws it: tilted and lilac, so it reads as a note and not as part of the design. */
export const ViewerNote = memo(function ViewerNote({ note, onHeight }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => onHeight(note.id, el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [note.id, onHeight]);
  return (
    <div
      ref={ref}
      className="note is-read-only"
      style={{
        left: note.x,
        top: note.y,
        width: NOTE_SIZE.width,
        minHeight: NOTE_SIZE.height,
        transform: `rotate(${NOTE_ANGLE}deg)`,
      }}
    >
      <p>
        {note.runs.map((r, i) =>
          // biome-ignore lint/suspicious/noArrayIndexKey: runs are positional and never reordered
          r.bold ? <b key={i}>{r.text}</b> : <span key={i}>{r.text}</span>,
        )}
      </p>
    </div>
  );
});
