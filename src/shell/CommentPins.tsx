import { useState, useSyncExternalStore } from 'react';
import type { Thread } from '../shared/comment.ts';
import type { FrameModel } from './board.ts';
import type { Size } from './camera.ts';
import { type PinRectStore, placePins } from './pins.ts';
import type { View } from './viewport.ts';
import './Comments.css';

interface Props {
  threads: Thread[];
  frames: FrameModel[];
  sizes: Record<string, Size>;
  connected: Record<string, boolean>;
  /** Where each screen sees pinned elements: followed here, every frame, rather than by the whole shell. */
  rects: PinRectStore;
  view: View;
  selectedId: string | null;
  /** Where a new comment is being written, in world px. */
  draft: { x: number; y: number } | null;
  onOpen: (threadId: string) => void;
  onPost: (body: string) => Promise<void>;
  onCancel: () => void;
}

const initial = (t: Thread) => (t.messages[0]?.author.name.trim()[0] ?? '?').toUpperCase();

/**
 * Comment pins over the board. They stay the same size at any zoom (like
 * frame names), so they're drawn in screen px rather than inside the world.
 */
export function CommentPins({ view, selectedId, draft, onOpen, onPost, onCancel, ...props }: Props) {
  const rects = useSyncExternalStore(props.rects.subscribe, props.rects.get);
  // Resolved threads leave the canvas, except the one open in the panel.
  const spots = placePins(props.threads, props.frames, props.sizes, props.connected, rects).spots.filter(
    (s) => !s.thread.resolved || s.thread.id === selectedId,
  );
  const screen = (p: { x: number; y: number }) => ({ left: view.x + p.x * view.z, top: view.y + p.y * view.z });
  return (
    <div className="comment-layer">
      {spots.map((s) => {
        const t = s.thread;
        const first = t.messages[0];
        const replies = t.messages.length - 1;
        const label =
          `Comment by ${first.author.name}: ${first.body}` +
          (replies ? ` (${replies} ${replies === 1 ? 'reply' : 'replies'})` : '') +
          (s.moved ? '. Its element may have changed.' : '');
        return (
          <button
            type="button"
            key={`${t.id}:${s.frameId ?? ''}`}
            className={`comment-pin${t.id === selectedId ? ' is-selected' : ''}${s.moved ? ' is-moved' : ''}${t.resolved ? ' is-resolved' : ''}`}
            style={screen(s)}
            aria-label={label}
            title={label}
            data-thread={t.id}
            // The canvas would take the press as a background click (clearing the selection).
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onOpen(t.id)}
          >
            {initial(t)}
            {s.moved && <span className="comment-pin-badge" aria-hidden="true" />}
          </button>
        );
      })}
      {draft && <Composer style={screen(draft)} onPost={onPost} onCancel={onCancel} />}
    </div>
  );
}

function Composer({
  style,
  onPost,
  onCancel,
}: {
  style: { left: number; top: number };
  onPost: (body: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const post = async () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await onPost(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post');
      setBusy(false);
    }
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: keeps presses in the composer from reaching the canvas
    <div className="comment-composer" style={style} onPointerDown={(e) => e.stopPropagation()}>
      <span className="comment-pin is-draft" aria-hidden="true" />
      <form
        className="comment-card"
        onSubmit={(e) => {
          e.preventDefault();
          post();
        }}
      >
        <textarea
          // biome-ignore lint/a11y/noAutofocus: dropping a pin starts typing, as in Figma
          autoFocus
          aria-label="Comment"
          placeholder="Add a comment"
          value={body}
          maxLength={10_000}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              post();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onCancel();
            }
          }}
        />
        {error && <p className="comment-error">{error}</p>}
        <div className="comment-actions">
          <span className="hint">⌘↵ to post</span>
          <button type="button" className="link-btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary-btn" disabled={!body.trim() || busy}>
            Post
          </button>
        </div>
      </form>
    </div>
  );
}
