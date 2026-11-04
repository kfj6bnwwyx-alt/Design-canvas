/** For work nobody is waiting on, such as a background save: the person running the canvas should still hear it failed. */
export const warnIfFailed =
  (what: string) =>
  (err: Error): void => {
    console.error(`canvas: ${what}: ${err.message}`);
  };
