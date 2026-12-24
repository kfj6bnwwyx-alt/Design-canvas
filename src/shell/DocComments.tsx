import { type KeyboardEvent, type RefObject, useRef, useState } from 'react';
import { quoteOf } from '../shared/docQuote.ts';
import { CommentForm } from './CommentForm.tsx';
import { countLabel } from './docThreads.ts';
import { CommentIcon } from './icons.tsx';

export interface DocCommentsProps {
  /** Open threads on the document. */
  count: number;
  /** Who can be mentioned in a new one. */
  names: string[];
  onPost: (body: string) => Promise<unknown>;
  /** Show the document's threads in the Comments panel. */
  onShow: () => void;
}

interface Props extends DocCommentsProps {
  /** What's typed and not posted, for whoever closes the document. */
  unposted: RefObject<string>;
  /** The text selected in the document now, to quote. */
  selected: () => string;
}

/** Commenting on the document that's open: how many comments it has, and a box to write one, without closing it. */
export function DocComments({ count, names, onPost, onShow, unposted, selected }: Props) {
  // The box while it's open, with what it starts with.
  const [writing, setWriting] = useState<{ quote: string } | null>(null);
  const [posted, setPosted] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const stop = () => {
    unposted.current = '';
    setWriting(null);
    button.current?.focus();
  };
  const post = async (body: string) => {
    await onPost(body);
    setPosted(true);
    stop();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !writing) return;
    // The box's alone: the document stays open.
    e.preventDefault();
    e.stopPropagation();
    stop();
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Esc from any control of the box closes it
    <div className="doc-comments" onKeyDown={onKeyDown}>
      <span className="sr-only" role="status">
        {posted && !writing ? 'Comment posted' : ''}
      </span>
      {count > 0 && (
        <button type="button" className="doc-comments-count" onClick={onShow} title="Show them in the Comments panel">
          {countLabel(count)}
        </button>
      )}
      <button
        ref={button}
        type="button"
        className="doc-comments-add"
        aria-expanded={!!writing}
        title="Comment on this document (quoting what's selected)"
        // A press on the button leaves the selection in the document alone.
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => {
          if (writing) return stop();
          setPosted(false);
          setWriting({ quote: quoteOf(selected()) });
        }}
      >
        <CommentIcon />
        Comment
      </button>
      {writing && (
        <div className="doc-comments-box">
          <CommentForm
            initial={writing.quote}
            names={names}
            onPost={post}
            onCancel={stop}
            onType={(body) => {
              unposted.current = body.trim();
            }}
          />
        </div>
      )}
    </div>
  );
}
