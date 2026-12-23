// What the server says when the project's code changes (server/codeWatch.ts, the `code-changed` event), and how the
// shell reads it.

import { isObject, str } from './guards.ts';

/** The most files a change names; one of more says none. */
export const MAX_FILES = 50;

/** A burst of changes to the project's code: when its first file and its last were written, in ms since the epoch. */
export interface CodeChange {
  from: number;
  at: number;
  /**
   * The files written, from the project's folder with `/` between, where pages load each module by itself
   * (server/detect/unbundled.ts); absent when they can't all be named, one outside the project among them.
   */
  files?: string[];
  /** Which change this is since the canvas started, so a tab that missed some knows. */
  count?: number;
}

const isFiles = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= MAX_FILES && v.every((file) => str(file));

export function parseCodeChange(v: unknown): CodeChange | null {
  if (!isObject(v) || !Number.isFinite(v.from) || !Number.isFinite(v.at)) return null;
  return {
    from: v.from as number,
    at: v.at as number,
    ...(isFiles(v.files) && { files: v.files }),
    ...(Number.isInteger(v.count) && { count: v.count as number }),
  };
}
