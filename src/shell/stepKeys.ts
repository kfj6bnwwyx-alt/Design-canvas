// The step's keys pressed outside its dialog: on the bar above a published board or the panel beside it, and on the
// canvas's panel while Claude waits for a yes. The dialog has its own.

import { isTyping, type KeyLike } from '../shared/input.ts';
import { closesPopup } from './popupKeys.ts';

/** What has keys of its own: an open menu or dialog closes by Esc, and a list is searched by letters. */
const OWN_KEYS = '[role="listbox"], [role="menu"], [role="dialog"], dialog';

/** What moves by the arrows: those, and controls that have no use for Esc or a letter. */
const OWN_ARROWS = `${OWN_KEYS}, [role="radiogroup"], [role="slider"], [role="separator"]`;

const ARROWS: Partial<Record<string, 1 | -1>> = { ArrowLeft: -1, ArrowRight: 1 };

type Press = Pick<KeyLike, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'> & { target: EventTarget | null };

/** Whether what has the focus (`own`, or a field) keeps this key, or it's held with something that makes it another. */
function kept(e: Press, own: string): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey) return true;
  return isTyping(e.target) || (e.target instanceof Element && !!e.target.closest(own));
}

/** Which way an arrow steps, or null when the press isn't the step's. */
export function arrowStep(e: Press): 1 | -1 | null {
  if (e.shiftKey || kept(e, OWN_ARROWS)) return null;
  return ARROWS[e.key] ?? null;
}

/** Whether a press ends the step: Esc, or P, which held down does it once. */
export function closesStep(e: Press & Pick<KeyboardEvent, 'repeat' | 'isComposing'>): boolean {
  if (kept(e, OWN_KEYS)) return false;
  return closesPopup(e) || (e.key.toLowerCase() === 'p' && !e.repeat);
}
