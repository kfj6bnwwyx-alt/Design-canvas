/**
 * Answers that can come back out of order: each `begin()` makes every earlier one stale, and the `current` it returns
 * says whether its answer is still the latest asked for, so an older answer arriving late is dropped.
 */
export function latestOnly(): () => () => boolean {
  let latest = 0;
  return () => {
    const mine = ++latest;
    return () => mine === latest;
  };
}
