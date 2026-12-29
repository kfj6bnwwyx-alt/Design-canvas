import { useState } from 'react';
import { type MenuSpot, menuSpot } from './menuSpot.ts';
import { type GroupProps, Sides } from './StyleGroups.tsx';
import { useClosedByMoving } from './TokenMenu.tsx';
import { useOutsideClose } from './useOutsideClose.ts';

/** The list's width, as the stylesheet gives it, and its two rows with what is round them. */
const WIDTH = 270;
const HEIGHT = 68;

function spotFor(button: HTMLElement): MenuSpot {
  return menuSpot(button.getBoundingClientRect(), HEIGHT, { width: innerWidth, height: innerHeight }, WIDTH);
}

interface Props {
  group: GroupProps;
  /** Which of the two the number is, and what it reads. */
  shown: { of: 'padding' | 'margin'; text: string };
  marks: { changed: boolean; warn: string | undefined };
}

/** The space round an element as one button, which opens both of the panel's rows of sides. */
export function SpaceMenu({ group, shown, marks }: Props) {
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  const open = spot !== null;
  const close = () => setSpot(null);
  // Esc goes to a token list open over the rows first, which closes itself.
  const ref = useOutsideClose(open, close, () => !!ref.current?.querySelector('.token-choices'));
  useClosedByMoving(open, ref, close);
  const classes = ['bar-button', marks.changed && 'is-changed', marks.warn && 'is-off-scale'].filter(Boolean).join(' ');
  return (
    <div className="bar-space" ref={ref}>
      <button
        type="button"
        className={classes}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={[`Space, ${shown.of}`, marks.warn].filter(Boolean).join('\n')}
        onClick={(e) => setSpot(open ? null : spotFor(e.currentTarget))}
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
