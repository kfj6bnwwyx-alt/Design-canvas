// What the server says when the project's code changes (server/codeWatch.ts, the `code-changed` event), and how the
// shell reads it.

import { isObject } from './guards.ts';

/** A burst of changes to the project's code: when its first file and its last were written, in ms since the epoch. */
export interface CodeChange {
  from: number;
  at: number;
}

export function parseCodeChange(v: unknown): CodeChange | null {
  if (!isObject(v) || !Number.isFinite(v.from) || !Number.isFinite(v.at)) return null;
  return { from: v.from as number, at: v.at as number };
}
