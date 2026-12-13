// Whether the canvas's own server is answering, from the app-status polls the shell already makes (`useAppStatus`).

/** Polls in a row that got no answer before the canvas is called gone: one is a blip, the next poll is two seconds away. */
export const GONE_AFTER = 2;

/** The count of polls in a row with no answer, after one more poll: it starts over with any answer. */
export function nextMisses(misses: number, answered: boolean): number {
  return answered ? 0 : misses + 1;
}

/** Whether the canvas's server has stopped answering. */
export function canvasGone(misses: number): boolean {
  return misses >= GONE_AFTER;
}
