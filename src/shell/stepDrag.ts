// A finger dragging while stepping: it moves a tall page up and down, as the wheel does. Two fingers are a pinch, which
// does nothing while the zoom is held.

export class FingerScroll {
  /** Where each finger down was last heard, in px down the screen. */
  private fingers = new Map<number, number>();
  private pinched = false;

  down(id: number, y: number): void {
    this.fingers.set(id, y);
    if (this.fingers.size > 1) this.pinched = true;
  }

  /** How far to scroll the page for this move. */
  move(id: number, y: number): number {
    const was = this.fingers.get(id);
    if (was === undefined) return 0;
    this.fingers.set(id, y);
    return this.pinched ? 0 : was - y;
  }

  up(id: number): void {
    this.fingers.delete(id);
    if (!this.fingers.size) this.pinched = false;
  }
}
