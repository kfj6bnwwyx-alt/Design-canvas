// Calling into what the page can replace (its media's `play`, an animation's `playbackRate`, `document.hasFocus`) on the
// way to holding or letting go of its motion. What that throws is the page's doing, and stops only the one call: a
// screen is never left held, nor the inspector's loop stopped, by the page's own code.

/** `fn`'s result, or `otherwise` if it throws. */
export function attempt<T>(fn: () => T, otherwise: T): T {
  try {
    return fn();
  } catch {
    return otherwise;
  }
}
