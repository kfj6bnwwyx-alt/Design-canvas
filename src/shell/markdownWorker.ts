// The Markdown parser off the page's thread (`markdownReading.ts`): one document in, its blocks out.

import { parseDocument } from '../shared/markdown.ts';

/** How long the parser may take here, where nothing waits on it: many times what a page may spend. */
const BUDGET = 20_000;

self.onmessage = (e: MessageEvent<string>) => self.postMessage(parseDocument(e.data, BUDGET));
