import { useEffect, useRef } from 'react';

interface Props {
  /** What the comment is on, in words. */
  what: string;
  /** The screen's label, when it's on one. */
  screen?: string | null;
  /** GitHub's new-issue form, filled in. */
  href: string;
  /** A new one moves focus to its own link. */
  of: unknown;
  onClose: () => void;
}

/** What a comment being started says: where it's going, and the link that takes it there. */
export function CommentCard({ what, screen, href, of, onClose }: Props) {
  const link = useRef<HTMLAnchorElement>(null);
  // For the keyboard: the link is what to do next.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per comment started
  useEffect(() => {
    link.current?.focus({ preventScroll: true });
  }, [of]);
  return (
    <>
      <header className="viewer-popover-head">
        <span className="viewer-popover-what">{what}</span>
        <button type="button" className="viewer-btn is-icon" onClick={onClose} aria-label="Close" title="Close  Esc">
          ×
        </button>
      </header>
      {screen && <p className="viewer-popover-screen">On {screen}</p>}
      <p className="viewer-popover-text">
        Comments go to the project’s GitHub issues, so you need a GitHub account to leave one.
      </p>
      <a ref={link} className="viewer-popover-link" href={href} target="_blank" rel="noopener noreferrer">
        Comment on GitHub
      </a>
    </>
  );
}
