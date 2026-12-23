import { useEffect, useId, useRef, useState } from 'react';
import type { PublishedDoc } from '../shared/published.ts';
import { Markdown } from '../shell/Markdown.tsx';
import { CommentCard } from './CommentCard.tsx';
import { docParts } from './docCards.ts';

interface Props {
  slug: string;
  doc: PublishedDoc;
  /** GitHub's new-issue form for a comment on this document; absent where the board takes none. */
  comment?: string;
  onClose: () => void;
}

/**
 * A whole document over the board, to read. A modal dialog: the board behind it can't be reached by Tab or a screen
 * reader while it's open, and since it isn't inside the board, the wheel and a drag scroll it and never pan the board.
 */
export function DocReader({ slug, doc, comment, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const page = useRef<HTMLElement>(null);
  const titleId = useId();
  const [composing, setComposing] = useState(false);
  const start = useRef<HTMLButtonElement>(null);
  const stop = () => {
    setComposing(false);
    start.current?.focus();
  };
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    d.showModal();
    // The page, not the close button, so the arrow keys and Page Down scroll it at once.
    page.current?.focus();
    return () => d.close();
  }, []);
  const { title, body } = docParts(doc);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a click on the backdrop closes it; Escape and the close button do from the keyboard
    <dialog
      ref={dialog}
      className="doc-reader doc-page"
      aria-labelledby={titleId}
      // Escape: the dialog would close itself, behind React's back.
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // With a comment being started, Escape lets go of that first: ahead of the board's keys, which would close all.
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !composing) return;
        e.preventDefault();
        stop();
      }}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog itself.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="doc-reader-bar">
        <span className="doc-reader-file">{`${slug}.md`}</span>
        {comment && (
          <button ref={start} type="button" className="doc-reader-comment" onClick={() => setComposing(true)}>
            Comment on this document
          </button>
        )}
        <button type="button" className="doc-reader-close" onClick={onClose} aria-label="Close the document">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>
      {composing && comment && (
        <div className="doc-reader-composer" role="group" aria-label="New comment">
          <CommentCard what={`Document · ${slug}`} href={comment} of={comment} onClose={stop} />
        </div>
      )}
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the page scrolls, so it takes focus for the keys that scroll it */}
      <article ref={page} className="doc-reader-page" tabIndex={0} aria-labelledby={titleId}>
        <h1 id={titleId} className="doc-reader-title">
          {title}
        </h1>
        <Markdown text={body} />
      </article>
    </dialog>
  );
}
