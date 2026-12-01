import type { View } from '../shell/viewport.ts';
import type { PinSpot } from './pinSpots.ts';
import '../shell/Comments.css';

interface Props {
  spots: PinSpot[];
  view: View;
  selectedId: string | null;
  onSelect: (threadId: string) => void;
}

const preview = (body: string) => (body.length > 120 ? `${body.slice(0, 119)}…` : body);

/** Comment pins over the board, the same size at any zoom: drawn in screen px and not inside the world. */
export function PinLayer({ spots, view, selectedId, onSelect }: Props) {
  return (
    <div className="comment-layer">
      {spots.map((s) => {
        const first = s.thread.messages[0];
        const label =
          `Comment ${s.number}${first ? ` by ${first.author.name}: ${preview(first.body)}` : ''}` +
          (s.moved ? '. Its element may have changed.' : '');
        return (
          <button
            type="button"
            key={`${s.thread.id}:${s.screen ?? ''}`}
            className={`comment-pin${s.thread.id === selectedId ? ' is-selected' : ''}${s.moved ? ' is-moved' : ''}${s.thread.resolved ? ' is-resolved' : ''}`}
            style={{ left: view.x + s.x * view.z, top: view.y + s.y * view.z }}
            aria-label={label}
            aria-pressed={s.thread.id === selectedId}
            title={label}
            data-thread={s.thread.id}
            onClick={() => onSelect(s.thread.id)}
          >
            {s.number}
            {s.moved && <span className="comment-pin-badge" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}
