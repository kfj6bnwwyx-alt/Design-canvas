// Reading a document to show it. A short one is parsed as it's drawn. A long one is parsed in a worker, where it can
// take the time it needs without stalling the board, so it isn't cut short at the page's budget (`PARSE_BUDGET`): its
// start shows meanwhile. Where a worker can't start (a published board opened as a file) the page parses it, as before.

import { useEffect, useState } from 'react';
import { type MdBlock, parseDocument } from '../shared/markdown.ts';

/** The longest text parsed as it's drawn: tens of milliseconds' work. */
export const SHORT = 20_000;
/** How much of a long text is shown while the rest is read. */
const START = 8_000;
/** How long a worker may take before the page parses the text itself: past what the worker gives the parser. */
export const WORKER_LIMIT = 30_000;

type StartWorker = () => Worker;

const startWorker: StartWorker = () =>
  new Worker(new URL('./markdownWorker.ts', import.meta.url), { type: 'module', name: 'markdown' });

/** The start of a long text, to the end of a block if there's one to stop at. */
export function startOf(text: string): string {
  const start = text.slice(0, START);
  const end = Math.max(start.lastIndexOf('\n\n'), start.lastIndexOf('\n\r\n'), start.lastIndexOf('\r\r'));
  return end > 0 ? start.slice(0, end) : start;
}

/** Has a worker parse the text, or the page if it can't; `done` hears once. Gives a way to stop, after which it doesn't. */
export function readInWorker(text: string, done: (blocks: MdBlock[]) => void, start = startWorker): () => void {
  let worker: Worker | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let over = false;
  const stop = () => {
    over = true;
    clearTimeout(timer);
    worker?.terminate();
  };
  const finish = (blocks: () => MdBlock[]) => {
    if (over) return;
    stop();
    done(blocks());
  };
  const here = () => finish(() => parseDocument(text));
  try {
    worker = start();
    worker.onmessage = (e: MessageEvent<MdBlock[]>) => finish(() => e.data);
    worker.onerror = here;
    worker.onmessageerror = here;
    timer = setTimeout(here, WORKER_LIMIT);
    worker.postMessage(text);
  } catch {
    here();
  }
  return stop;
}

/** Blocks as they're shown, and the text they're the whole of; null when they're only its start. */
interface Shown {
  blocks: MdBlock[];
  of: string | null;
}

const isLong = (text: string) => text.length > SHORT;

const first = (text: string): Shown =>
  isLong(text) ? { blocks: parseDocument(startOf(text)), of: null } : { blocks: parseDocument(text), of: text };

/**
 * The text's blocks, and whether they're only a stand-in while a long text is read: its start, or, when it's another
 * version of a text already shown (Claude changed the file), that one, so the page stays where it was scrolled.
 */
export function useBlocks(text: string): { blocks: MdBlock[]; reading: boolean } {
  const [shown, setShown] = useState(() => first(text));
  // A short text is parsed as it's drawn, so an old one is never shown in its place.
  const now = isLong(text) || shown.of === text ? shown : first(text);
  if (now !== shown) setShown(now);
  useEffect(() => {
    if (isLong(text)) return readInWorker(text, (blocks) => setShown({ blocks, of: text }));
  }, [text]);
  return { blocks: now.blocks, reading: now.of !== text };
}
