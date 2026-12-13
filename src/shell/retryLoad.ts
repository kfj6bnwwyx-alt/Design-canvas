/** How long a first load that failed waits before it quietly tries again. */
export const RETRY_MS = 5000;

/**
 * Run `attempt` now and, while it keeps failing (resolving false or rejecting), again every `ms`. `onFail` hears each
 * failure, so a panel can say so meanwhile. Returns a function that stops it, for an effect's cleanup.
 */
export function retryLoad(attempt: () => Promise<boolean>, onFail: () => void, ms = RETRY_MS): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    attempt()
      .catch(() => false)
      .then((ok) => {
        if (stopped || ok) return;
        onFail();
        timer = setTimeout(run, ms);
      });
  };
  run();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
