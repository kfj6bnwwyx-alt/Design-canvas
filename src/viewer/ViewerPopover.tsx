import { type RefObject, useEffect } from 'react';
import type { PublishedBoard } from '../shared/published.ts';
import { frameLabel } from '../shell/board.ts';
import type { View } from '../shell/viewport.ts';
import { CommentPopover } from './CommentPopover.tsx';
import { boardAddress, type CommentDraft, issueLink } from './commentDraft.ts';

interface Props {
  published: PublishedBoard;
  draft: CommentDraft | null;
  view: View;
  viewport: RefObject<HTMLElement | null>;
  onClose: () => void;
}

/**
 * The comment being started, if there is one, with its link to GitHub. It goes at a press anywhere but on it. A press
 * in a framed page never gets here, but a click there with the Comment tool starts another comment in its place.
 */
export function ViewerPopover({ published, draft, view, viewport, onClose }: Props) {
  useEffect(() => {
    if (!draft) return;
    const onPress = (e: PointerEvent) => {
      if (!(e.target instanceof Element && e.target.closest('.viewer-popover'))) onClose();
    };
    window.addEventListener('pointerdown', onPress, true);
    return () => window.removeEventListener('pointerdown', onPress, true);
  }, [draft, onClose]);

  if (!draft || !published.issues) return null;
  const frame = published.board.frames.find((f) => f.id === draft.screen);
  const area = {
    width: viewport.current?.clientWidth ?? innerWidth,
    height: viewport.current?.clientHeight ?? innerHeight,
  };
  return (
    <CommentPopover
      draft={draft}
      screen={frame ? frameLabel(frame) : null}
      href={issueLink(published.issues, draft, frame, boardAddress(location.href))}
      view={view}
      area={area}
      onClose={onClose}
    />
  );
}
