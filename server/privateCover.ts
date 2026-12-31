// Covering what a page marks private while its picture is taken (src/inspector/coverPrivate.ts), in every frame of the
// page. A picture that can't be known to have it covered isn't taken: it goes to a published board, or to Claude.

import fs from 'node:fs/promises';
import type { Frame, JSHandle, Page } from 'playwright-core';
import type { Covered, EmptyFields } from '../src/shared/privacy.ts';
import { builtFiles } from './publish/built.ts';

/** What scripts/build.mjs calls the capture bundle's exports. */
export const CAPTURE_GLOBAL = '__canvasCapture';

/** Tries, for a page that keeps adding what it marks: each is a picture taken and thrown away. */
const TRIES = 4;

/** No picture was taken, since what is private on it might show. */
export class NotCovered extends Error {}

const NOT_COVERED =
  'What the page marks private couldn’t be covered, so no picture was taken: the page kept changing it.';

/** What to cover beside what the page marks itself, and the elements to say of whether they are private. */
interface ToCover {
  selectors: readonly string[];
  find: readonly string[];
  /** Which fields are drawn with nothing in them; a password's and a secret's, unless it says every one. */
  fields?: EmptyFields;
}

interface CoveredShot {
  png: Buffer;
  /** How many parts were covered. */
  covered: number;
  /** How many fields were drawn with nothing in them. */
  fields: number;
  /** For each element looked for, whether it is private. */
  found: boolean[];
}

const captureBundle = async (): Promise<string> =>
  fs.readFile((await builtFiles()).capture, 'utf8').catch(() => {
    throw new Error(
      'The canvas isn’t built, so what a page marks private can’t be covered in a picture: run npm run build.',
    );
  });

/** What a frame is covered by, or null where it couldn't be: it went away, or was loading something else. */
interface FrameCover {
  frame: Frame;
  cover: JSHandle<Covered> | null;
}

/** Asks of a frame that loaded something else as the picture was taken, for one that loads again and again. */
const ASKS = 4;

/** Cover one frame. A frame inside the page may be between two pages of its own; the page itself may not. */
async function coverFrame(page: Page, frame: Frame, script: string): Promise<FrameCover> {
  try {
    return { frame, cover: (await frame.evaluateHandle(script)) as JSHandle<Covered> };
  } catch (err) {
    if (frame === page.mainFrame()) throw err;
    return { frame, cover: null };
  }
}

const holds = async ({ cover }: FrameCover): Promise<boolean> =>
  cover ? cover.evaluate((c) => c.holds()).catch(() => false) : false;

/** Whether a frame has nothing to cover, so that what it loads, and when, shows nothing private. */
async function hasNothing(frame: Frame, script: string): Promise<boolean> {
  for (let i = 0; i < ASKS; i++) {
    if (frame.isDetached()) return true;
    const any = await frame
      .evaluate<boolean>(`(() => { const c = ${script}; c.off(); return c.any; })()`)
      .catch(() => null);
    if (any !== null) return !any;
  }
  return false;
}

/** Whether every frame now in the page was covered on the picture, or has nothing to cover. */
async function allCovered(page: Page, covers: FrameCover[], script: string): Promise<boolean> {
  const sure = await Promise.all(
    page.frames().map(async (frame) => {
      const own = covers.find((c) => c.frame === frame);
      if (own && (await holds(own))) return true;
      return frame !== page.mainFrame() && hasNothing(frame, script);
    }),
  );
  return !sure.includes(false);
}

const NOTHING = { count: 0, fields: 0, found: [] as boolean[] };

/** What was covered in a frame. */
const saidOf = async ({ cover }: FrameCover) =>
  cover?.evaluate(({ count, fields, found }) => ({ count, fields, found })).catch(() => NOTHING) ?? NOTHING;

async function attempt(page: Page, bundle: string, what: ToCover, shoot: () => Promise<Buffer>) {
  const covers: FrameCover[] = [];
  const call = (find: readonly string[]) =>
    `${CAPTURE_GLOBAL}.cover(${[what.selectors, find, what.fields ?? 'secret'].map((v) => JSON.stringify(v)).join(', ')})`;
  try {
    for (const frame of page.frames()) {
      const find = frame === page.mainFrame() ? what.find : [];
      covers.push(await coverFrame(page, frame, `${bundle}\n;${call(find)}`));
    }
    const png = await shoot();
    const again = `(() => { ${bundle}\n;return ${call([])}; })()`;
    if (!(await allCovered(page, covers, again))) return null;
    const said = await Promise.all(covers.map(saidOf));
    const sum = (of: 'count' | 'fields') => said.reduce((n, s) => n + s[of], 0);
    return { png, covered: sum('count'), fields: sum('fields'), found: said[0]?.found ?? [] };
  } finally {
    // A page that went away has nothing to put back.
    await Promise.all(covers.map(({ cover }) => cover?.evaluate((c) => c.off()).catch(() => {})));
  }
}

/** The picture `shoot` takes, with what is private in the page covered, or an error where it can't be. */
export async function coveredShot(page: Page, what: ToCover, shoot: () => Promise<Buffer>): Promise<CoveredShot> {
  const bundle = await captureBundle();
  for (let i = 0; i < TRIES; i++) {
    const shot = await attempt(page, bundle, what, shoot);
    if (shot) return shot;
  }
  throw new NotCovered(NOT_COVERED);
}
