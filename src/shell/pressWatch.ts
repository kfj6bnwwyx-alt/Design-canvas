// Whether a press on the shell is being held: the board isn't slid from under one.

export function watchPress(target: Window): { held: () => boolean; stop: () => void } {
  let held = false;
  const down = () => {
    held = true;
  };
  const up = () => {
    held = false;
  };
  // A press let go over a screen ends in the screen's page: the next move here says no button is down.
  const move = (e: PointerEvent) => {
    if (e.buttons === 0) held = false;
  };
  const events = [
    ['pointerdown', down],
    ['pointerup', up],
    ['pointercancel', up],
    ['pointermove', move],
  ] as const;
  for (const [type, hear] of events) target.addEventListener(type, hear, true);
  // Not in the capture phase, where every field losing the focus would be heard.
  target.addEventListener('blur', up);
  return {
    held: () => held,
    stop: () => {
      for (const [type, hear] of events) target.removeEventListener(type, hear, true);
      target.removeEventListener('blur', up);
    },
  };
}
