import { ELEMENT_MAP_VERSION, mapOmitted, parseElementMap } from '../../src/shared/elementMap.ts';
import { isObject } from '../../src/shared/guards.ts';
import type { ElementSnapshot } from '../../src/shared/protocol.ts';
import type { FoundRect, ScreenBrowser, ShadowStyle, Size, TokenValue } from '../screenshot.ts';

/** A picture to take of a screen, and the elements whose pins need placing on it. */
export interface CaptureJob {
  screen: string;
  url: string;
  /** The device's window, which the page lays out in, as it does in the canvas. */
  device: Size;
  /** The screen's size, and the picture's: the top of the page, which can run below the device's window. */
  size: Size;
  find: { thread: string; selector: string }[];
  /** A stylesheet to wear when the picture is taken: the unsent edits, with `--unsent-edits`. */
  css?: string;
  /** The same for edits inside web components' shadow roots. */
  shadow?: ShadowStyle[];
  /** Waiting design token values, worn by the canvas's preview. */
  tokens?: TokenValue[];
  /** What the project leaves out of every copy of a page. */
  leaveOut?: string[];
}

export type CaptureResult =
  | {
      ok: true;
      png: Uint8Array;
      capturedAt: string;
      found: Record<string, FoundRect | null>;
      /** Those of the elements looked for that are private, by the same names. */
      hidden: string[];
      /** How many parts of the page are covered on the picture. */
      covered: number;
      /** How many fields are drawn with nothing in them. */
      fields: number;
      /** What was on the picture, to inspect it by; missing when it couldn't be recorded. */
      elements?: ElementSnapshot[];
      /** How many elements on the picture there was no room to record. */
      omitted?: number;
    }
  | { ok: false; why: string };

export interface CaptureSettings {
  /** The built dist/inspector-capture.js; without it, pictures are taken with no elements. */
  collect?: string;
  now?: () => string;
}

/** The first line of an error, as Playwright's run on for many. */
const firstLine = (err: unknown) => String((err as Error).message ?? err).split('\n')[0];

/** What the page reported, checked as the viewer will check it; nothing when there are no elements to keep. */
export function keptElements(reported: unknown): { elements?: ElementSnapshot[]; omitted?: number } {
  const data = isObject(reported) ? reported : {};
  const elements = parseElementMap({ version: ELEMENT_MAP_VERSION, elements: data.elements });
  if (!elements?.length) return {};
  const omitted = mapOmitted(data);
  return { elements, ...(omitted && { omitted }) };
}

async function captureOne(browser: ScreenBrowser, job: CaptureJob, s: CaptureSettings): Promise<CaptureResult> {
  try {
    const {
      png,
      found,
      elements,
      status,
      hidden,
      covered = 0,
      fields = 0,
    } = await browser.capture(job.url, job.device, {
      clip: job.size,
      find: job.find.map((f) => f.selector),
      collect: s.collect,
      css: job.css,
      shadow: job.shadow,
      tokens: job.tokens,
      leaveOut: job.leaveOut,
      // As a snapshot has them, since the board is for anyone to read.
      fields: 'all',
    });
    // A picture of an error page would pass for the screen: say the page isn't there instead.
    if (status !== undefined && status >= 400) return { ok: false, why: `the page answered ${status}` };
    const kept = s.collect ? keptElements(elements) : {};
    return {
      ok: true,
      png,
      capturedAt: (s.now ?? (() => new Date().toISOString()))(),
      found: Object.fromEntries(job.find.map((f, i) => [f.thread, found[i] ?? null])),
      hidden: job.find.filter((_, i) => hidden?.[i]).map((f) => f.thread),
      covered,
      fields,
      ...kept,
    };
  } catch (err) {
    return { ok: false, why: firstLine(err) };
  }
}

/** Take each picture in turn, in the one browser: a board can have many screens, and a browser each is slow and heavy. */
export async function captureAll(
  browser: ScreenBrowser,
  jobs: CaptureJob[],
  settings: CaptureSettings = {},
): Promise<Map<string, CaptureResult>> {
  const results = new Map<string, CaptureResult>();
  for (const job of jobs) results.set(job.screen, await captureOne(browser, job, settings));
  return results;
}
