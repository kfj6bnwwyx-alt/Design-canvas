// `.canvas/issues.json`: every issue `canvas issues` has pulled, so one whose thread was deleted here isn't added back.
// It's the project's, shared through git like the comments, so it's sorted with one address to a line: two people
// pulling at once merge cleanly.

import { canvasFile, readOwnFile, writeOwnFile } from '../ownFile.ts';

export const PULLED_FILE = 'issues.json';
const VERSION = 1;

/** The file's text for these addresses. */
export const pulledText = (pulled: string[]): string =>
  `${JSON.stringify({ version: VERSION, pulled: [...new Set(pulled)].sort() }, null, 2)}\n`;

/** The addresses in the file's text; null when it can't be read all through, which nothing may then write over. */
export function parsePulled(text: string): string[] | null {
  try {
    const { version, pulled } = JSON.parse(text) as { version?: unknown; pulled?: unknown };
    if (version !== VERSION || !Array.isArray(pulled)) return null;
    return pulled.every((p) => typeof p === 'string') ? (pulled as string[]) : null;
  } catch {
    return null;
  }
}

/** The issues pulled before: none with no file; null when there's a file the canvas can't read. */
export async function readPulled(project: string): Promise<string[] | null> {
  try {
    const text = await readOwnFile(project, canvasFile(project, PULLED_FILE));
    return text === null ? [] : parsePulled(text);
  } catch {
    return null;
  }
}

export const writePulled = (project: string, pulled: string[]) =>
  writeOwnFile(project, canvasFile(project, PULLED_FILE), pulledText(pulled));

/** Whether the list changed, so the file needs writing. */
export const pulledChanged = (before: string[], after: string[]) => pulledText(before) !== pulledText(after);
