import { describeAnchor } from '../shared/comment.ts';
import { placeCard } from '../shell/pins.ts';
import type { View } from '../shell/viewport.ts';
import { CommentCard } from './CommentCard.tsx';
import type { CommentDraft } from './commentDraft.ts';

interface Props {
  draft: CommentDraft;
  /** The screen's label, or null on the canvas. */
  screen: string | null;
  /** GitHub's new-issue form, filled in. */
  href: string;
  view: View;
  /** The board's size on screen, to keep the card inside it. */
  area: { width: number; height: number };
  onClose: () => void;
}

/** Roughly how big the card is, to place it before it's measured. */
const CARD = { width: 300, height: 180 };

/** Where a comment is going, and the link that takes it there: the board itself can't keep one. */
export function CommentPopover({ draft, screen, href, view, area, onClose }: Props) {
  const pin = { left: view.x + draft.at.x * view.z, top: view.y + draft.at.y * view.z };
  const { left, top } = placeCard(pin, CARD, area);
  const what = draft.anchor.kind === 'canvas' ? 'A spot on the canvas' : describeAnchor(draft.anchor);
  return (
    <>
      <span className="comment-pin is-draft-spot" style={pin} aria-hidden="true" />
      <div className="viewer-popover" role="dialog" aria-label="New comment" style={{ left, top, width: CARD.width }}>
        <CommentCard what={what} screen={screen} href={href} of={draft} onClose={onClose} />
      </div>
    </>
  );
}
