import { type RefObject, useEffect, useLayoutEffect } from 'react';
import { frameLabel } from '../model/board.ts';
import type { PublishedBoard } from '../model/publishedBoard.ts';
import type { View } from '../model/viewport.ts';
import { numbered, twinNumbers } from '../shell/outline.ts';
import { CommentPopover } from './CommentPopover.tsx';
import { boardAddress, type CommentDraft, issueLink } from './commentDraft.ts';
import { focusBack } from './focusBack.ts';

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
  // Esc or the close button gives focus back to what had it before the card took it: a press elsewhere leaves it where
  // it went. A layout effect, so it reads the opener before the card's own link takes focus.
  const open = Boolean(draft && published.issues);
  useLayoutEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    return () => focusBack(opener, () => null);
  }, [open]);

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
  const nth = frame && twinNumbers(published.board).get(frame.id);
  const area = {
    width: viewport.current?.clientWidth ?? innerWidth,
    height: viewport.current?.clientHeight ?? innerHeight,
  };
  return (
    <CommentPopover
      draft={draft}
      screen={frame ? numbered(frameLabel(frame), nth) : null}
      href={issueLink(published.issues, draft, frame, boardAddress(location.href), nth)}
      view={view}
      area={area}
      onClose={onClose}
    />
  );
}
