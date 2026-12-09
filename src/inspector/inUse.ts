// What makes a screen in use beyond the pointer and the selection: focus inside its page (someone typing in it after
// moving the pointer off, where an app that draws its text on a frame would otherwise type blind), and being the
// screen the board has chosen (`set-focus`, heard on its way to the wheel, wheel.ts).

import type { WheelFocus } from './wheel.ts';

/** The board's choice of this screen, heard as it's passed on to `wheel`. */
export function hearChosen(wheel: WheelFocus): { wheel: WheelFocus; chosen: () => boolean } {
  let chosen = false;
  return {
    wheel: {
      setFocus: (focused) => {
        chosen = focused;
        wheel.setFocus(focused);
      },
      boardWheel: () => wheel.boardWheel(),
    },
    chosen: () => chosen,
  };
}

/** Focus is inside this page. */
export const pageHasFocus = (): boolean => document.hasFocus();
