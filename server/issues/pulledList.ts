// `.canvas/issues.json`: every issue `canvas issues` has pulled, so one whose thread was deleted here isn't added back.
// It's the project's, shared through git like the comments, so it's sorted with one address to a line: two people
// pulling at once merge cleanly.

import { canvasFile, readOwnFile, writeOwnFile } from '../ownFile.ts';

export const PULLED_FILE = 'issues.json';
/** The first version lists the pulled issues; the second also lists what was posted back, which an older canvas must not drop. */
const VERSION = 1;
const VERSION_WITH_PUSHED = 2;
/** The third also holds, per repository, the newest update a complete pull saw, so the next reads only what changed. */
const VERSION_WITH_SINCE = 3;

/** What `canvas issues` remembers: the issues pulled, and what was posted to them from here (by `pushPlan.ts`'s keys). */
export interface PulledState {
  pulled: string[];
  pushed: string[];
  /** Per repository (lower case), the time of the newest update seen by a complete pull. */
  since: Record<string, string>;
}

const sorted = (list: string[]) => [...new Set(list)].sort();

/** The file's text for this state. Nothing posted yet is the first version, so a canvas that doesn't know of posting reads it. */
export const pulledText = (pulled: string[], pushed: string[] = [], since: Record<string, string> = {}): string => {
  const marks = Object.keys(since).sort();
  return `${JSON.stringify(
    {
      version: marks.length ? VERSION_WITH_SINCE : pushed.length ? VERSION_WITH_PUSHED : VERSION,
      pulled: sorted(pulled),
      ...(pushed.length && { pushed: sorted(pushed) }),
      ...(marks.length && { since: Object.fromEntries(marks.map((k) => [k, since[k]])) }),
    },
    null,
    2,
  )}\n`;
};

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((p) => typeof p === 'string');

const isMarks = (v: unknown): v is Record<string, string> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((t) => typeof t === 'string');

/** The state in the file's text; null when it can't be read all through, which nothing may then write over. */
export function parsePulled(text: string): PulledState | null {
  try {
    const { version, pulled, pushed, since } = JSON.parse(text) as Record<string, unknown>;
    if (!isStrings(pulled)) return null;
    if (version === VERSION && pushed === undefined) return { pulled, pushed: [], since: {} };
    if (version === VERSION_WITH_PUSHED && isStrings(pushed)) return { pulled, pushed, since: {} };
    if (version === VERSION_WITH_SINCE && (pushed === undefined || isStrings(pushed)) && isMarks(since))
      return { pulled, pushed: pushed ?? [], since };
    return null;
  } catch {
    return null;
  }
}

const NOTHING: PulledState = { pulled: [], pushed: [], since: {} };

/** The state kept before: none with no file; null when there's a file the canvas can't read. */
export async function readPulled(project: string): Promise<PulledState | null> {
  try {
    const text = await readOwnFile(project, canvasFile(project, PULLED_FILE));
    return text === null ? NOTHING : parsePulled(text);
  } catch {
    return null;
  }
}

export const writePulled = (
  project: string,
  pulled: string[],
  pushed: string[] = [],
  since: Record<string, string> = {},
) => writeOwnFile(project, canvasFile(project, PULLED_FILE), pulledText(pulled, pushed, since));

/** Whether the list changed, so the file needs writing. */
export const pulledChanged = (before: string[], after: string[]) => pulledText(before) !== pulledText(after);
