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
  /** The Comment tool is in hand: a click, or Enter, comments on the document rather than opening it. */
  commenting: boolean;
  onOpen: (card: Doc) => void;
  onComment: (card: Doc) => void;
  /** The card's height as its text makes it, for the lines that end at its edge. */
  onHeight: (id: string, height: number) => void;
}

/**
 * What makes a card a button: a click, Enter or Space. It holds headings and lists, which a <button> can't, so it's one
 * to assistive technology only.
 */
const actions = (verb: string, title: string, act: () => void) => ({
  role: 'button',
  tabIndex: 0,
  'aria-label': `${verb} the document ${title}`,
  onClick: (e: MouseEvent) => {
    e.stopPropagation();
    act();
  },
  onKeyDown: (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    act();
  },
});

/** A document's card, as the canvas draws one: an upright page with its title and the start of its text, rendered. */
export const ViewerDoc = memo(function ViewerDoc({ card, doc, commenting, onOpen, onComment, onHeight }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => onHeight(card.id, el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [card.id, onHeight]);
  const style = { left: card.x, top: card.y, width: card.width };
  const button = actions(commenting ? 'Comment on' : 'Open', doc?.title ?? card.slug, () =>
    (commenting ? onComment : onOpen)(card),
  );
  if (!doc)
    return (
      // There's nothing to open, but the document can be commented on: it's only too long, or its file is gone.
      <div
        ref={ref}
        className="doc-card doc-page is-missing"
        style={style}
        data-doc-id={card.id}
        {...(commenting && button)}
      >
        <Head title={card.slug} />
        <p className="doc-card-missing">{NOT_PUBLISHED}</p>
        <Foot text={footerOf(card.slug, undefined)} />
      </div>
    );
  return (
    <div ref={ref} className="doc-card doc-page" style={style} data-doc-id={card.id} {...button}>
      <Head title={doc.title} />
      <div className="doc-card-preview" aria-hidden="true">
        <Markdown text={docPreview(doc)} />
      </div>
      <Foot text={footerOf(card.slug, doc)} />
    </div>
  );
});
