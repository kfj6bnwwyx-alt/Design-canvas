/**
 * What the notices say, as one value: a notice box that failed is drawn again when this changes, and not at every render
 * of the objects it's handed, which are new each time.
 */
export const noticesKey = (said: readonly (string | boolean | null | undefined)[]): string => JSON.stringify(said);
