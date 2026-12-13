// When a board save fails (the server is down or unreachable), how long to wait before sending it again.

const FIRST_MS = 2000;
const MAX_MS = 30_000;

/** The wait after the `failures`th failure in a row (1 for the first): doubling from two seconds up to thirty. */
export function retryDelay(failures: number): number {
  return Math.min(MAX_MS, FIRST_MS * 2 ** Math.max(0, failures - 1));
}
