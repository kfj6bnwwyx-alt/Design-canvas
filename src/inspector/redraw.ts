// When the inspector's redraw loop runs: while it shows something (a box, a pin, a working mark) and that thing is
// moving, rather than every frame for as long as anything is shown. A box resting on a still page, or on a page whose
// animation is somewhere else, then costs nothing per frame: running the loop at all kept the browser drawing that
// screen every frame. The page stirring (pageStir.ts) or the pointer moving starts it, and it keeps going while what
// it draws keeps moving. A draw that doesn't say whether anything moved (`undefined`) is taken as always moving.

import { PageStir } from './pageStir.ts';

export interface Drawing {
  /** Draw what's shown, saying whether any of it moved. */
  // biome-ignore lint/suspicious/noConfusingVoidType: a draw that says nothing, as the published viewer's
  draw: () => boolean | void;
  /** Whether anything is shown. */
  busy: () => boolean;
  /** The page changed: something not found may be there now. */
  changed?: () => void;
}

export class Redraw {
  private readonly stir: PageStir;

  constructor(
    private readonly page: Drawing,
    /** Restart the loop. */
    wake: () => void,
  ) {
    this.stir = new PageStir(
      wake,
      () => this.moved(),
      () => page.changed?.(),
    );
  }

  /** One frame of the loop. */
  readonly tick = (): void => {
    if (this.moved()) this.stir.poke();
  };

  /** Asked after each frame: whether to go on to the next. */
  readonly busy = (): boolean => {
    const shown = this.page.busy();
    this.stir.watch(shown);
    return shown && this.stir.moving;
  };

  private moved(): boolean {
    return this.page.draw() !== false;
  }
}
