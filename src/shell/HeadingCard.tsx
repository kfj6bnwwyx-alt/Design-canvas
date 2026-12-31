import { memo, type PointerEvent, useLayoutEffect, useRef, useState } from 'react';
import type { Heading } from '../model/board.ts';
import { standVars } from '../model/headingStand.ts';
import { MAX_HEADING_TEXT, oneLine } from '../model/headings.ts';
import { dragStyle, useDragPlace } from './useItemDragView.ts';
import './Headings.css';

/** What a heading tells the board. One object for the board's whole life, so a heading redraws only for what it shows. */
export interface HeadingEvents {
  onPointerDown: (e: PointerEvent<HTMLElement>, heading: Heading) => void;
  /** Start writing it (an id), or stop (null). */
  onEdit: (id: string | null) => void;
  onChange: (id: string, text: string) => void;
}

interface Props {
  heading: Heading;
  selected: boolean;
  editing: boolean;
  events: HeadingEvents;
  /** Its rank among the headings that give way far out (headingYield.ts), if it is one. */
  yieldRank?: number;
  /** How it stands among what is around it (headingStand.ts). */
  gap?: number;
  room?: number;
  under?: number;
  reach?: number;
}

/** The class a heading's size and side give it, and whether something above it limits its type. */
export const headingClass = (h: Pick<Heading, 'size' | 'align'>, room: number | undefined, more = ''): string =>
  `heading heading-${h.size}${h.align === 'right' ? ' is-right' : ''}${room === undefined ? '' : ' is-capped'}${more}`;

/** A heading on the canvas: type with no box, moved by its text, written in place with a double-click. */
export const HeadingCard = memo(function HeadingCard(props: Props) {
  const { heading, selected, editing, events, yieldRank, gap, room, under, reach } = props;
  const dragged = dragStyle(useDragPlace(heading.id), heading.x, heading.y);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a canvas object moved by pointer; its actions are in the panel and on the keyboard
    <div
      data-canvas-item={`heading:${heading.id}`}
      className={headingClass(heading, room, selected ? ' is-selected' : '')}
      data-yield={yieldRank}
      style={{ left: heading.x, top: heading.y, ...standVars(heading, { gap, room, under, reach }), ...dragged }}
      onPointerDown={(e) => events.onPointerDown(e, heading)}
      onDoubleClick={() => events.onEdit(heading.id)}
    >
      {editing ? (
        <HeadingInput
          text={heading.text}
          onChange={(text) => events.onChange(heading.id, text)}
          onDone={() => events.onEdit(null)}
        />
      ) : (
        <span className="heading-text">{heading.text}</span>
      )}
      {heading.sub && <span className="heading-sub">{heading.sub}</span>}
    </div>
  );
});

/**
 * One line of text. What's typed goes to the board as it's typed, unless it's empty: a heading with no text says
 * nothing, so it keeps its last words, and a field emptied and left is what they were.
 */
function HeadingInput({
  text,
  onChange,
  onDone,
}: {
  text: string;
  onChange: (text: string) => void;
  onDone: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(text);
  useLayoutEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <input
      ref={ref}
      type="text"
      className="heading-input"
      aria-label="Heading"
      maxLength={MAX_HEADING_TEXT}
      spellCheck={false}
      value={value}
      onChange={(e) => {
        setValue(e.target.value);
        const next = oneLine(e.target.value, MAX_HEADING_TEXT);
        if (next) onChange(next);
      }}
      onBlur={onDone}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
      }}
    />
  );
}
