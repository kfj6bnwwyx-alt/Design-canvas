import type { Change, Edit } from './edit.ts';
import { isObject } from './guards.ts';

const ID = /^[\w~-]{1,64}$/;

const str = (v: unknown, max = 10_000): v is string => typeof v === 'string' && v.length <= max;

function isChange(c: unknown): c is Change {
  return (
    isObject(c) &&
    str(c.prop, 64) &&
    str(c.from, 500) &&
    str(c.to, 500) &&
    (c.breakpoint === undefined || str(c.breakpoint, 64)) &&
    (c.media === undefined || str(c.media, 200)) &&
    (c.offScale === undefined || c.offScale === true)
  );
}

/**
 * Whether this is a whole edit, from the shell, a file or a browser's storage. The server and the shell both go by this,
 * so what one takes the other can use. Whether its `thread` is one is for each to decide.
 */
export function isEdit(e: unknown): e is Edit {
  if (!isObject(e) || !isObject(e.element) || !Array.isArray(e.changes)) return false;
  const el = e.element;
  return (
    typeof e.id === 'string' &&
    ID.test(e.id) &&
    str(el.page, 2048) &&
    str(el.selector, 2000) &&
    str(el.classes) &&
    str(el.text) &&
    str(el.html) &&
    e.changes.length > 0 &&
    e.changes.length <= 50 &&
    e.changes.every(isChange)
  );
}
