import { useContext, useLayoutEffect, useState } from 'react';
import { commitDraft, holdsDraft } from './barFocus.ts';
import { PreferredSide } from './menuSideContext.ts';
import { type MenuSide, type MenuSpot, menuSpot } from './menuSpot.ts';
import { type GroupProps, Sides } from './StyleGroups.tsx';
import { useClosedByMoving } from './TokenMenu.tsx';
import { useOutsideClose } from './useOutsideClose.ts';

/** The list's width, as the stylesheet gives it, and its two rows with what is round them. */
const WIDTH = 270;
const HEIGHT = 68;

function spotFor(button: HTMLElement, prefer: MenuSide | undefined): MenuSpot {
  return menuSpot(button.getBoundingClientRect(), HEIGHT, { width: innerWidth, height: innerHeight }, WIDTH, prefer);
}

interface Props {
  group: GroupProps;
  /** Which of the two the number is, and what it reads. */
  shown: { of: 'padding' | 'margin'; text: string };
  marks: { changed: boolean; warn: string | undefined };
}

/** The space round an element as one button, which opens both of the panel's rows of sides. */
export function SpaceMenu({ group, shown, marks }: Props) {
  // Read as it opens: an open list keeps its side, whatever the bar does.
  const prefer = useContext(PreferredSide);
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  const open = spot !== null;
  const close = () => {
    commitDraft(ref.current);
    setSpot(null);
  };
  // Esc goes first to a field being typed in, which discards it, and to a token list open over the rows, which closes.
  const ref = useOutsideClose(
    open,
    close,
    () => !!ref.current?.querySelector('.token-choices'),
    () => holdsDraft(ref.current, document.activeElement),
  );
  useClosedByMoving(open, ref, close);
  // A dialog takes the focus as it opens, at its first side.
  useLayoutEffect(() => {
    if (open) ref.current?.querySelector('input')?.focus({ preventScroll: true });
  }, [open, ref]);
  const classes = ['bar-button', marks.changed && 'is-changed', marks.warn && 'is-off-scale'].filter(Boolean).join(' ');
  return (
    <div className="bar-space" ref={ref}>
      <button
        type="button"
        className={classes}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={[`Space, ${shown.of}: ${shown.text}`, marks.warn].filter(Boolean).join('\n')}
        onClick={(e) => (open ? close() : setSpot(spotFor(e.currentTarget, prefer)))}
      >
        <span className="field-word">Space</span> <span className="bar-value">{shown.text}</span>
      </button>
      {open && (
        <div className="space-menu" role="dialog" aria-label="Space" style={spot}>
          <Sides {...group} name="padding" />
          <Sides {...group} name="margin" />
        </div>
      )}
    </div>
  );
}
