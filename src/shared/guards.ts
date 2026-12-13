/** A JSON object, or anything else that's safe to read fields from. Arrays count as objects to `typeof`, so not here. */
export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** A string of at most `max` characters (10,000 unless said). */
export const str = (v: unknown, max = 10_000): v is string => typeof v === 'string' && v.length <= max;
