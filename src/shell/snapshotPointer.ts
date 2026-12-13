// When a snapshot's frame takes the pointer. Its inspector saying `ready` makes the snapshot readable, but a frame
// that has only just been drawn isn't hit by the pointer for a few tens of ms: a press then lands on the frame's
// element in the board, which does nothing with it, and the pick is lost. So the board keeps the pointer (a press
// reaches the screen, which is what it does before the snapshot answers) until the snapshot has been readable for a
// moment (SPEC.md, "Last-seen snapshots").

/** How long a snapshot has been readable before it takes the pointer, in ms: well past when a new frame is hit. */
export const POINTER_AFTER = 150;

type Timer = (run: () => void, ms: number) => unknown;
type Cancel = (timer: unknown) => void;

/**
 * Call `set(true)` once `readable` has held for `POINTER_AFTER` ms, and `set(false)` at once when it isn't. Returns what
 * stops the wait, for an effect's cleanup.
 */
export function takePointerWhenSettled(
  readable: boolean,
  set: (open: boolean) => void,
  later: Timer = setTimeout,
  cancel: Cancel = (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
): () => void {
  if (!readable) {
    set(false);
    return () => {};
  }
  const timer = later(() => set(true), POINTER_AFTER);
  return () => cancel(timer);
}
