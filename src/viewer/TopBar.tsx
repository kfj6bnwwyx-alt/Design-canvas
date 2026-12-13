import type { ReactNode } from 'react';
import { OUTLINE_TOGGLE } from '../shell/outlineKeys.ts';
import { publishedText } from './dateText.ts';

interface Props {
  title: string;
  publishedAt: string;
  /** Where the tool switch goes. */
  tools?: ReactNode;
  zoom: number;
  openThreads: number;
  commentsOpen: boolean;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onFit: () => void;
  onToggleComments: () => void;
  outlineOpen: boolean;
  onToggleOutline: () => void;
}

/** The title, how to move around, and the comments toggle. */
export function TopBar(props: Props) {
  const published = publishedText(props.publishedAt);
  return (
    <header className="viewer-bar">
      <div className="viewer-title">
        <h1>{props.title}</h1>
        {published && <span className="viewer-published">{published}</span>}
      </div>
      <p className="viewer-readonly">A read-only copy of the board.</p>
      {props.tools && <div className="viewer-tools">{props.tools}</div>}
      <div className="viewer-controls">
        <div className="viewer-zoom" role="group" aria-label="Zoom">
          <button
            type="button"
            className="viewer-btn is-icon"
            onClick={props.onZoomOut}
            aria-label="Zoom out"
            title="Zoom out (−)"
          >
            −
          </button>
          <output className="viewer-zoom-value" aria-label="Zoom level">
            {Math.round(props.zoom * 100)}%
          </output>
          <button
            type="button"
            className="viewer-btn is-icon"
            onClick={props.onZoomIn}
            aria-label="Zoom in"
            title="Zoom in (+)"
          >
            +
          </button>
          <button type="button" className="viewer-btn" onClick={props.onFit} title="Fit the whole board (1)">
            Fit
          </button>
        </div>
        <button
          type="button"
          className="viewer-btn"
          {...{ [OUTLINE_TOGGLE]: '' }}
          aria-pressed={props.outlineOpen}
          aria-controls="outline"
          title="A list of the screens, drafts, documents and notes on the board"
          onClick={props.onToggleOutline}
        >
          Outline
        </button>
        <button
          type="button"
          className="viewer-btn"
          aria-pressed={props.commentsOpen}
          aria-controls="viewer-comments"
          aria-label={`Comments, ${props.openThreads} open`}
          onClick={props.onToggleComments}
        >
          Comments
          <span className="viewer-count" aria-hidden="true">
            {props.openThreads}
          </span>
        </button>
      </div>
    </header>
  );
}
