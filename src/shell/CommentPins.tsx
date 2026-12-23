import { useState, useSyncExternalStore } from 'react';
import type { Thread } from '../shared/comment.ts';
import type { Doc, FrameModel } from './board.ts';
import { CommentCard } from './CommentCard.tsx';
import type { Size } from './camera.ts';
import { MentionField } from './MentionField.tsx';
import { type PinRectStore, placePins } from './pins.ts';
import { screenComments } from './screenFocus.ts';
import { useBusyAction } from './useBusyAction.ts';
import type { View } from './viewport.ts';
import './Comments.css';

interface Props {
  threads: Thread[];
  /** Who can be mentioned in a new comment. */
  names: string[];
  frames: FrameModel[];
  /** The documents' cards on show, whose threads are pinned to them. */
  docs: Doc[];
  sizes: Record<string, Size>;
  connected: Record<string, boolean>;
  /** Where each screen sees pinned elements: followed here, every frame, rather than by the whole shell. */
  rects: PinRectStore;
  view: View;
  selectedId: string | null;
  /** The comment floating open on the canvas, on the screen whose pin opened it. */
  floating: { id: string; frameId: string | null } | null;
  /** Where a new comment is being written, in world px. */
  draft: { x: number; y: number } | null;
  onOpen: (threadId: string, frameId: string | null) => void;
  onCloseFloating: () => void;
  onReply: (id: string, body: string) => Promise<unknown>;
  onResolve: (id: string, resolved: boolean) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
  onPost: (body: string) => Promise<void>;
  onCancel: () => void;
}

const initial = (t: Thread) => (t.messages[0]?.author.name.trim()[0] ?? '?').toUpperCase();

/** What a pin says to a screen reader and as its tooltip: the opening comment, the replies, and a warning if it moved. */
function pinLabel(t: Thread, moved: boolean | undefined): string {
  const replies = t.messages.length - 1;
  return (
    `Comment by ${t.messages[0].author.name}: ${t.messages[0].body}` +
    (replies ? ` (${replies} ${replies === 1 ? 'reply' : 'replies'})` : '') +
    (moved ? '. Its element may have changed.' : '')
  );
}

const pinClass = (selected: boolean, moved: boolean | undefined, resolved: boolean | undefined) =>
  `comment-pin${selected ? ' is-selected' : ''}${moved ? ' is-moved' : ''}${resolved ? ' is-resolved' : ''}`;

/**
 * Comment pins over the board. They stay the same size at any zoom (like
 * frame names), so they're drawn in screen px rather than inside the world.
 */
export function CommentPins({ view, selectedId, floating, draft, onOpen, onPost, onCancel, ...props }: Props) {
  const rects = useSyncExternalStore(props.rects.subscribe, props.rects.get);
  // Resolved threads leave the canvas, except the one open in the panel.
  const spots = placePins(props.threads, props.frames, props.sizes, props.connected, rects, props.docs).spots.filter(
    (s) => !s.thread.resolved || s.thread.id === selectedId,
  );
  const floatingSpots = floating ? spots.filter((s) => s.thread.id === floating.id) : [];
  const floatingSpot = floatingSpots.find((s) => s.frameId === floating?.frameId) ?? floatingSpots[0];
  const screen = (p: { x: number; y: number }) => ({ left: view.x + p.x * view.z, top: view.y + p.y * view.z });
  return (
    <div className="comment-layer">
      {spots.map((s) => {
        const t = s.thread;
        const label = pinLabel(t, s.moved);
        return (
          <button
            type="button"
            key={`${t.id}:${s.frameId ?? ''}`}
            className={pinClass(t.id === selectedId, s.moved, t.resolved)}
            style={screen(s)}
            aria-label={label}
            title={label}
            data-thread={t.id}
            // The canvas would take the press as a background click (clearing the selection).
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              onOpen(t.id, s.frameId);
              // The pin is on a screen: its page scrolls with the wheel, as after a comment dropped there.
              if (s.frameId) screenComments.chose(s.frameId, performance.now());
            }}
          >
            {initial(t)}
            {s.moved && <span className="comment-pin-badge" aria-hidden="true" />}
          </button>
        );
      })}
      {floatingSpot && (
        <CommentCard
          key={floatingSpot.thread.id}
          thread={floatingSpot.thread}
          pin={screen(floatingSpot)}
          names={props.names}
          onReply={props.onReply}
          onResolve={props.onResolve}
          onDelete={props.onDelete}
          onClose={props.onCloseFloating}
        />
      )}
      {draft && <Composer style={screen(draft)} names={props.names} onPost={onPost} onCancel={onCancel} />}
    </div>
  );
}

function Composer({
  style,
  names,
  onPost,
  onCancel,
}: {
  style: { left: number; top: number };
  names: string[];
  onPost: (body: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [body, setBody] = useState('');
  const { busy, error, act } = useBusyAction('Could not post');
  const post = () => {
    if (body.trim() && !busy) act(() => onPost(body));
  };
  return (
    // Keeps presses in the composer from reaching the canvas.
    <div className="comment-composer" style={style} onPointerDown={(e) => e.stopPropagation()}>
      <span className="comment-pin is-draft" aria-hidden="true" />
      <form
        className="comment-card"
        onSubmit={(e) => {
          e.preventDefault();
          post();
        }}
      >
        <MentionField
          autoFocus
          label="Comment"
          placeholder="Add a comment. @ to mention"
          value={body}
          names={names}
          onChange={setBody}
          onSubmit={post}
          onEscape={onCancel}
        />
        {error && (
          <p className="comment-error" role="alert">
            {error}
          </p>
        )}
        <div className="comment-actions">
          <button type="button" className="link-btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary-btn" disabled={!body.trim() || busy}>
            Post <kbd className="btn-kbd">⌘↵</kbd>
          </button>
        </div>
      </form>
    </div>
  );
}
