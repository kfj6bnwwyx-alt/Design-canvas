import { expect, it } from 'vitest';
import { BROWSER } from './screenshot.ts';

// Playwright turns Chrome's sandbox off unless told otherwise.
it('keeps Chrome in its sandbox', () => {
  expect(BROWSER.chromiumSandbox).toBe(true);
});
