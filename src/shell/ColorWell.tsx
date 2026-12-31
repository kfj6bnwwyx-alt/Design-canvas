// The swatch every colour field has: a button that opens the canvas's own picker (SPEC.md, "The colour picker").

import { type CSSProperties, useContext, useLayoutEffect, useRef, useState } from 'react';
import { isTransparent, wellHex } from '../model/colors.ts';
import { commitDraft, holdsDraft } from './barFocus.ts';
import { ColorPicker, type ColorPickerProps } from './ColorPicker.tsx';
import { PreferredSide } from './menuSideContext.ts';
import { type MenuSide, type MenuSpot, menuSpot } from './menuSpot.ts';
import { useClosedByMoving } from './TokenMenu.tsx';
import { useOutsideClose } from './useOutsideClose.ts';

/** The dialog's width, as the stylesheet gives it, and about what the picker comes to with every row. */
const WIDTH = 260;
const HEIGHT = 230;

function spotFor(button: HTMLElement, prefer: MenuSide | undefined): MenuSpot {
  return menuSpot(button.getBoundingClientRect(), HEIGHT, { width: innerWidth, height: innerHeight }, WIDTH, prefer);
}

/** What the button says it holds. */
const nameOf = (label: string, paint: string): string => {
  const what = /colour$/i.test(label) ? label : `${label} colour`;
  return `${what}, ${(!isTransparent(paint) && wellHex(paint)) || 'none'}`;
};

interface Props extends ColorPickerProps {
  /** The colour the swatch shows. */
  paint: string;
}

export function ColorWell({ paint, ...picker }: Props) {
  // Read as it opens: an open picker keeps its side, whatever the bar does.
  const prefer = useContext(PreferredSide);
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  const open = spot !== null;
  const close = () => {
    commitDraft(ref.current);
    setSpot(null);
  };
  // Esc goes first to the colour being typed, which it discards.
  const ref = useOutsideClose(open, close, undefined, () => holdsDraft(ref.current, document.activeElement));
  const button = useRef<HTMLButtonElement>(null);
  // The panel scrolled or the window resized under an open picker: focus that was in it rests on its button, not on
  // the body, where ⌫ would act on what is selected.
  useClosedByMoving(open, ref, () => {
    const within = ref.current?.contains(document.activeElement);
    close();
    if (within) button.current?.focus({ preventScroll: true });
  });
  useLayoutEffect(() => {
    if (open) ref.current?.querySelector<HTMLInputElement>('input[type="range"]')?.focus({ preventScroll: true });
  }, [open, ref]);
  return (
    <div className="color-well" ref={ref}>
      <button
        ref={button}
        type="button"
        className="color-swatch"
        aria-label={nameOf(picker.label, paint)}
        aria-haspopup="dialog"
        aria-expanded={open}
        style={{ '--color': wellHex(paint) ?? '#000000' } as CSSProperties}
        onClick={(e) => (open ? close() : setSpot(spotFor(e.currentTarget, prefer)))}
      />
      {open && (
        <div className="color-dialog" role="dialog" aria-label={picker.label} title="" style={spot}>
          <ColorPicker {...picker} />
        </div>
      )}
    </div>
  );
}
