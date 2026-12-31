// Covering what a page marks private while its picture is taken (src/inspector/coverPrivate.ts), in every frame of the
// page. A picture that can't be known to have it covered isn't taken: it goes to a published board, or to Claude.

import fs from 'node:fs/promises';
import type { Frame, JSHandle, Page } from 'playwright-core';
import type { Covered } from '../src/shared/privacy.ts';
import { builtFiles } from './publish/built.ts';

/** What scripts/build.mjs calls the capture bundle's exports. */
export const CAPTURE_GLOBAL = '__canvasCapture';

/** Tries, for a page that keeps adding what it marks: each is a picture taken and thrown away. */
const TRIES = 4;

const NOT_COVERED =
  'What the page marks private couldn’t be covered, so no picture was taken: the page kept changing it.';

/** What to cover beside what the page marks itself, and the elements to say of whether they are private. */
interface ToCover {
  selectors: readonly string[];
  find: readonly string[];
}

interface CoveredShot {
  png: Buffer;
  /** How many parts were covered. */
  covered: number;
  /** For each element looked for, whether it is private. */
  found: boolean[];
}

const captureBundle = async (): Promise<string> =>
  fs.readFile((await builtFiles()).capture, 'utf8').catch(() => {
    throw new Error(
      'The canvas isn’t built, so what a page marks private can’t be covered in a picture: run npm run build.',
    );
  });

/** Cover one frame; null for one that went away meanwhile, which isn't in the picture. */
async function coverFrame(frame: Frame, script: string): Promise<JSHandle<Covered> | null> {
  try {
    return (await frame.evaluateHandle(script)) as JSHandle<Covered>;
  } catch (err) {
    if (frame.isDetached()) return null;
    throw err;
  }
}

const holds = (cover: JSHandle<Covered>, frame: Frame): Promise<boolean> =>
  cover.evaluate((c) => c.holds()).catch(() => frame.isDetached());

async function attempt(page: Page, bundle: string, what: ToCover, shoot: () => Promise<Buffer>) {
  const covers: { frame: Frame; cover: JSHandle<Covered> }[] = [];
  try {
    for (const frame of page.frames()) {
      const find = frame === page.mainFrame() ? what.find : [];
      const script = `${bundle}\n;${CAPTURE_GLOBAL}.cover(${JSON.stringify(what.selectors)}, ${JSON.stringify(find)})`;
      const cover = await coverFrame(frame, script);
      if (cover) covers.push({ frame, cover });
    }
    const frames = page.frames();
    const png = await shoot();
    // A frame that came as the picture was taken was never covered.
    const known = page.frames().every((f) => frames.includes(f) && covers.some((c) => c.frame === f));
    const held = await Promise.all(covers.map((c) => holds(c.cover, c.frame)));
    if (!known || held.includes(false)) return null;
    const said = await Promise.all(
      covers.map((c) =>
        c.cover.evaluate(({ count, found }) => ({ count, found })).catch(() => ({ count: 0, found: [] })),
      ),
    );
    return { png, covered: said.reduce((sum, s) => sum + s.count, 0), found: said[0]?.found ?? [] };
  } finally {
    // A page that went away has nothing to put back.
    await Promise.all(covers.map((c) => c.cover.evaluate((cover) => cover.off()).catch(() => {})));
  }
}

/** The picture `shoot` takes, with what is private in the page covered, or an error where it can't be. */
export async function coveredShot(page: Page, what: ToCover, shoot: () => Promise<Buffer>): Promise<CoveredShot> {
  const bundle = await captureBundle();
  for (let i = 0; i < TRIES; i++) {
    const shot = await attempt(page, bundle, what, shoot);
    if (shot) return shot;
  }
  throw new Error(NOT_COVERED);
}
