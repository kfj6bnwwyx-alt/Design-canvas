import type { NamedThing } from '../../src/shared/names.ts';
import { samePage } from '../../src/shared/paths.ts';
import { boardFullWhy, MAX_SCREENS, type ScreenRequest } from '../../src/shared/proposal.ts';

const DEFAULT_DEVICE = 'Laptop';

/**
 * Why a screen can't be asked for because the board is full, else null. A page already on the board at that size is
 * let through: the canvas answers it as it does below the limit (reloaded, not added). An option with no size of its
 * own takes its screen's, which only the canvas knows, so the canvas decides that one.
 */
export function whyBoardFull(screens: NamedThing[], r: ScreenRequest): string | null {
  if (screens.length < MAX_SCREENS) return null;
  if (r.optionOf && !r.device) return null;
  const device = r.device ?? DEFAULT_DEVICE;
  if (screens.some((n) => (r.anySize || n.device === device) && samePage(n.page, r.page))) return null;
  return boardFullWhy(screens.length);
}
