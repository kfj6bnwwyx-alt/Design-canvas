// Who a wheel belongs to: the board, or the thing under the pointer. Shared by the shell, the published viewer and each
// screen's inspector, so a wheel behaves the same on a screen as on a card.
//
// A plain wheel pans the board, unless what's under the pointer is focused: the person chose it (it's the board's
// selection, or the screen open for use). Hovering never counts. Pinch and ⌘/Ctrl + wheel always zoom the board.
//
// A gesture belongs to whoever got its first event, until the wheel has been quiet for `WHEEL_QUIET_MS` (trackpad
// momentum included): a pan that started on the board keeps panning across a focused screen, and a scroll that
// started inside one keeps scrolling there rather than turning into a pan at the end of its content.

/** How long the wheel must be still before the next event starts a new gesture. Momentum events come every frame. */
export const WHEEL_QUIET_MS = 180;

export type WheelOwner = 'board' | 'item';

/**
 * Where one wheel event goes. `board`: pan or zoom the board. `item`: leave it to the focused thing under the pointer
 * (it scrolls, or holds still at its end for the rest of the gesture). `item-first`: nothing there can scroll this way,
 * so the page's own handlers may use it (a map, a carousel) and the board takes it if none does.
 */
export type WheelRoute = 'board' | 'item' | 'item-first';

export interface WheelSituation {
  zoom: boolean;
  /** The thing under the pointer is the one the person chose. */
  focused: boolean;
  /** Who has the gesture in progress, if one is. */
  ongoing: WheelOwner | null;
  /** Whether something under the pointer, in the focused thing, can still scroll this way. Asked only when needed. */
  canScroll: () => boolean;
}

export function routeWheel(s: WheelSituation): WheelRoute {
  if (s.zoom || !s.focused || s.ongoing === 'board') return 'board';
  if (s.ongoing === 'item' || s.canScroll()) return 'item';
  return 'item-first';
}

/** Who has the gesture in progress: the last owner, while the wheel hasn't been quiet since. */
export class WheelLatch {
  private owner: WheelOwner | null = null;
  private last = Number.NEGATIVE_INFINITY;

  constructor(private readonly quiet = WHEEL_QUIET_MS) {}

  ongoing(now: number): WheelOwner | null {
    return now - this.last <= this.quiet ? this.owner : null;
  }

  claim(owner: WheelOwner, now: number): void {
    this.owner = owner;
    this.last = now;
  }
}

/** The least time between two notices that the board is being wheeled, well inside the quiet time. */
export const NOTICE_EVERY_MS = 50;

/** Says "the board is being wheeled" at most every `NOTICE_EVERY_MS`, to whoever should hear it. */
export class WheelNotice {
  private last = Number.NEGATIVE_INFINITY;

  constructor(private readonly every = NOTICE_EVERY_MS) {}

  /** Whether to tell now. */
  due(now: number): boolean {
    if (now - this.last < this.every) return false;
    this.last = now;
    return true;
  }

  /** Someone new is listening: tell them at the next wheel. */
  reset(): void {
    this.last = Number.NEGATIVE_INFINITY;
  }
}
