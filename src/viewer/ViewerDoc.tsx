import { type KeyboardEvent, type MouseEvent, memo, useEffect, useRef } from 'react';
import type { PublishedDoc } from '../shared/published.ts';
import type { Doc } from '../shell/board.ts';
import { footerOf } from '../shell/docCards.ts';
import { DocIcon } from '../shell/icons.tsx';
import { Markdown } from '../shell/Markdown.tsx';
import { docPreview, NOT_PUBLISHED } from './docCards.ts';
import '../shell/DocCard.css';

/** The card's top, as the canvas draws it: what it is, and its title. */
function Head({ title }: { title: string }) {
  return (
    <header className="doc-card-head">
      <DocIcon />
      <p className="doc-card-title">{title}</p>
    </header>
  );
}

/** The card's foot: the pages it's about, or else its file. */
const Foot = ({ text }: { text: string }) => (
  <footer className="doc-card-foot">
    <span className="doc-card-about">{text}</span>
  </footer>
);

interface Props {
  card: Doc;
  /** Its document, or none when it wasn't published. */
  doc: PublishedDoc | undefined;
  /** Whether a click opens it: with the Comment tool a click is a spot on the board to comment on instead. */
  opens: boolean;
  onOpen: (card: Doc) => void;
  /** The card's height as its text makes it, for the lines that end at its edge. */
  onHeight: (id: string, height: number) => void;
}

/** A document's card, as the canvas draws one: an upright page with its title and the start of its text, rendered. */
export const ViewerDoc = memo(function ViewerDoc({ card, doc, opens, onOpen, onHeight }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => onHeight(card.id, el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [card.id, onHeight]);
  const style = { left: card.x, top: card.y, width: card.width };
  if (!doc)
    return (
      <div ref={ref} className="doc-card doc-page is-missing" style={style} data-doc-id={card.id}>
        <Head title={card.slug} />
        <p className="doc-card-missing">{NOT_PUBLISHED}</p>
        <Foot text={footerOf(card.slug, undefined)} />
      </div>
    );
  const onClick = (e: MouseEvent) => {
    if (!opens) return;
    e.stopPropagation();
    onOpen(card);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    // With the Comment tool a click is a spot to comment on, and a key has no spot: it does nothing.
    if (!opens) return;
    onOpen(card);
  };
  return (
    // A card holds headings and lists, which a <button> can't; it's a button to assistive technology all the same.
    <div
      ref={ref}
      className="doc-card doc-page"
      style={style}
      data-doc-id={card.id}
      role="button"
      tabIndex={0}
      aria-label={`Open the document ${doc.title}`}
      onClick={onClick}
      onKeyDown={onKeyDown}
    >
      <Head title={doc.title} />
      <div className="doc-card-preview" aria-hidden="true">
        <Markdown text={docPreview(doc)} />
      </div>
      <Foot text={footerOf(card.slug, doc)} />
    </div>
  );
});
