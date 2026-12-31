// What an agent sent, held against what the canvas knows an agent may send. A change of a draft goes ahead unasked only
// when every field of it is one listed here for its shape, at every level: a field nobody thought of is the one that
// could say the file goes somewhere else. What isn't listed is given back to be shown.

import { isObject } from '../../src/shared/guards.ts';

/** A value that must pass a test, a list of one shape, or an object that may have these fields and no others. */
export type Shape = ((v: unknown) => boolean) | readonly [Shape] | { readonly [field: string]: Shape };

/** Something the shape doesn't account for, and where it was. */
export interface Unread {
  at: string;
  value: unknown;
}

export const isText = (v: unknown): boolean => typeof v === 'string';
export const isNumber = (v: unknown): boolean => typeof v === 'number';
export const isFlag = (v: unknown): boolean => typeof v === 'boolean';
/** Known and nothing to do with what a request would change. */
export const anything = (): boolean => true;

const below = (at: string, field: string) => (at ? `${at}.${field}` : field);

/** Every part of a value its shape doesn't account for. A known field may be missing or null, which says nothing. */
export function unreadIn(v: unknown, shape: Shape, at = ''): Unread[] {
  if (v === null || v === undefined) return [];
  if (typeof shape === 'function') return shape(v) ? [] : [{ at, value: v }];
  if (Array.isArray(shape)) {
    return Array.isArray(v) ? v.flatMap((item, i) => unreadIn(item, shape[0], `${at}[${i}]`)) : [{ at, value: v }];
  }
  if (!isObject(v)) return [{ at, value: v }];
  const fields = shape as { readonly [field: string]: Shape };
  return Object.entries(v).flatMap(([field, value]) =>
    Object.hasOwn(fields, field) ? unreadIn(value, fields[field], below(at, field)) : [{ at: below(at, field), value }],
  );
}

/** A value for a card: text of several lines as it is, each set in so that none can pass for a line of the card's own. */
function valueShown(value: unknown): string {
  if (typeof value !== 'string' || !value.includes('\n')) return ` ${JSON.stringify(value)}`;
  return `\n${value.replace(/^/gm, '  ')}`;
}

/** What wasn't accounted for, for the person deciding. */
export const unreadShown = (parts: Unread[]): string =>
  parts.map(({ at, value }) => `${JSON.stringify(at).slice(1, -1) || 'all of it'}:${valueShown(value)}`).join('\n');
