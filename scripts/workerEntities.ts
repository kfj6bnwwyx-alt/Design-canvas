import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const PACKAGE = 'decode-named-character-reference';

/**
 * For the workers of the shell and the viewer. The Markdown parser reads entities (`&copy;`) through a package whose
 * browser version asks the page's `document`, which a worker hasn't got; this gives a worker the version with a table.
 * Only a build uses it: with Vite's dev server the worker fails to start and the page parses, as it did.
 */
export const workerEntities = (): Plugin => ({
  name: 'worker-entities',
  enforce: 'pre',
  resolveId: (id) =>
    id === PACKAGE ? fileURLToPath(new URL(`../node_modules/${PACKAGE}/index.js`, import.meta.url)) : null,
});
