// The keys while a published board is stepped through. The step's dialog has its own; these are the board's, pressed
// with the focus on the bar above or the panel beside it. A screen's page never reaches them.

import { isTyping } from '../shared/input.ts';
import type { ViewerKey } from './keys.ts';

/** What uses the arrows itself, and what has keys of its own. */
const OWN_ARROWS = '[role="radiogroup"], [role="listbox"], [role="menu"], [role="slider"], [role="dialog"], dialog';

const ARROWS: Partial<Record<string, 1 | -1>> = { ArrowLeft: -1, ArrowRight: 1 };

type ArrowPress = Pick<KeyboardEvent, 'key' | 'target' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>;

/** Which way an arrow steps, or null when the press isn't the step's. */
export function arrowStep(e: ArrowPress): 1 | -1 | null {
  if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return null;
  if (isTyping(e.target) || (e.target instanceof Element && e.target.closest(OWN_ARROWS))) return null;
  return ARROWS[e.key] ?? null;
}

/** Where one of the board's own keys goes. An open document keeps its keys, so Esc closes it and not the step. */
export function boardKeyGoesTo(key: ViewerKey, stepping: boolean, docOpen: boolean): 'board' | 'close-step' | null {
  if (!stepping || docOpen) return 'board';
  return key === 'leave' || key === 'step-through' ? 'close-step' : null;
}
