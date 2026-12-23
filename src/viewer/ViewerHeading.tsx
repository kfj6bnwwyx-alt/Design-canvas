import { memo } from 'react';
import type { Heading } from '../shell/board.ts';
import { headingClass } from '../shell/HeadingCard.tsx';
import { standVars } from '../shell/headingStand.ts';
import '../shell/Headings.css';

/** A heading, as the canvas draws it: type with the floor on screen that zoom gives it (zoomStyle.ts), read only. */
export const ViewerHeading = memo(function ViewerHeading({
  heading,
  yieldRank,
  gap,
  room,
  under,
  reach,
}: {
  heading: Heading;
  yieldRank?: number;
  gap?: number;
  room?: number;
  under?: number;
  reach?: number;
}) {
  return (
    <div
      className={headingClass(heading, room)}
      data-yield={yieldRank}
      style={{ left: heading.x, top: heading.y, ...standVars(heading, { gap, room, under, reach }) }}
    >
      <span className="heading-text">{heading.text}</span>
      {heading.sub && <span className="heading-sub">{heading.sub}</span>}
    </div>
  );
});
