const ID = /^[\w-]{1,64}$/;

/** Whether this reads as an id the canvas could have made: one word, of a sensible length. */
export const isId = (v: unknown): v is string => typeof v === 'string' && ID.test(v);
