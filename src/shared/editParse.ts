import type { Change, Edit, RejectedVersion } from './edit.ts';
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

/** The most rejected versions an edit carries. */
const MAX_REJECTED = 20;

function isRejected(r: unknown): r is RejectedVersion {
  return (
    isObject(r) &&
    str(r.variant, 200) &&
    str(r.selector, 2000) &&
    Array.isArray(r.changes) &&
    r.changes.length <= 50 &&
    r.changes.every(isChange)
  );
}

/**
 * What an edit says was turned down: the well-formed entries, at most `MAX_REJECTED`, or none. It's text for Claude to
 * read, from the shell, so each entry is checked as the edit's own changes are.
 */
export function cleanRejected(v: unknown): RejectedVersion[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const kept = v.filter(isRejected).slice(0, MAX_REJECTED);
  return kept.length ? kept : undefined;
}
