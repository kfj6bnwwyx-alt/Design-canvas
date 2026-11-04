/** A JSON object, or anything else that's safe to read fields from. Arrays count as objects to `typeof`, so not here. */
export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
