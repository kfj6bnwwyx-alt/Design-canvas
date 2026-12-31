import { memo, type PointerEvent } from 'react';
import type { Doc } from '../model/board.ts';
import { type DocInfo, docFile } from '../shared/docs.ts';
import { useAgentName } from './agentName.ts';
import { footerOf, previewOf } from './docCards.ts';
import { DocIcon } from './icons.tsx';
import { Markdown } from './Markdown.tsx';
import { dragStyle, useDragPlace, useDragSize } from './useItemDragView.ts';
import { useReportHeight } from './useReportHeight.ts';
import './DocCard.css';
import './Docs.css';

/** What a document's card tells the board. One object for the board's whole life, so a card redraws only for what it shows. */
export interface DocEvents {
  onPointerDown: (e: PointerEvent<HTMLElement>, doc: Doc) => void;
  onWidthPointerDown: (e: PointerEvent<HTMLElement>, doc: Doc) => void;
  onOpen: (id: string) => void;
  onHideFromAI: (id: string, hidden: boolean) => void;
  onHeight: (id: string, height: number) => void;
}

interface Props {
  doc: Doc;
  /** The file, as the server last said; undefined while the list loads or when the file is gone. */
  info: DocInfo | undefined;
  /** The list has loaded and the file isn't in it. */
  missing: boolean;
  selected: boolean;
  linkTarget: boolean;
  events: DocEvents;
}

function CardBody({ doc, info, missing }: Pick<Props, 'doc' | 'info' | 'missing'>) {
  if (missing) {
    return (
      <p className="doc-card-missing">
        This document’s file is missing: <code>{docFile(doc.slug)}</code>
      </p>
    );
  }
  const preview = info ? previewOf(info) : '';
  return (
    <div className="doc-card-preview">
      {preview.trim() ? <Markdown text={preview} /> : <p className="doc-card-empty">Double-click to write</p>}
    </div>
  );
}

/** A document on the board: an upright page with its title and the start of its text, unlike a tilted note. */
export const DocCard = memo(function DocCard({ doc, info, missing, selected, linkTarget, events }: Props) {
  const agent = useAgentName();
  const ref = useReportHeight(doc.id, events.onHeight);
  const dragged = dragStyle(useDragPlace(doc.id), doc.x, doc.y);
  // Its width as its edge is dragged: on the board once it's let go.
  const width = useDragSize(doc.id) ?? doc.width;
  const keep = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a canvas object moved by pointer; its actions are in the panel and on the keyboard
    <div
      ref={ref}
      data-canvas-item={`doc:${doc.id}`}
      className={`doc-card doc-page${selected ? ' is-selected' : ''}${linkTarget ? ' is-link-target' : ''}${missing ? ' is-missing' : ''}`}
      style={{ left: doc.x, top: doc.y, width, ...dragged }}
      data-doc={doc.slug}
      onPointerDown={(e) => events.onPointerDown(e, doc)}
      onDoubleClick={() => events.onOpen(doc.id)}
    >
      <header className="doc-card-head">
        <DocIcon />
        <h2 className="doc-card-title">{info?.title ?? doc.slug}</h2>
      </header>
      <CardBody doc={doc} info={info} missing={missing} />
      <footer className="doc-card-foot">
        <span className="doc-card-about" title={footerOf(doc.slug, info)}>
          {footerOf(doc.slug, info)}
        </span>
        <label
          className="doc-card-hide"
          title={`Keep this document, and the lines attached to it, from ${agent}`}
          onPointerDown={keep}
          onDoubleClick={keep}
        >
          Hide from AI
          <input
            type="checkbox"
            checked={!!doc.hiddenFromAI}
            onChange={(e) => events.onHideFromAI(doc.id, e.target.checked)}
            // After a click, canvas shortcuts go back to working (a focused input keeps them).
            onClick={(e) => e.detail > 0 && e.currentTarget.blur()}
          />
        </label>
      </footer>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a drag handle; the width is also in the panel */}
      <div
        className="doc-card-width"
        title="Drag to change the width"
        onPointerDown={(e) => events.onWidthPointerDown(e, doc)}
        onDoubleClick={keep}
      />
    </div>
  );
});
