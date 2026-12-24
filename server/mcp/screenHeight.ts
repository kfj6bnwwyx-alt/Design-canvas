import { z } from 'zod';
import { clampFrameHeight } from '../../src/shared/frameHeight.ts';

/** The height a tool can give a screen. One outside what a screen can be is brought within it (clampFrameHeight). */
export const screenHeight = () =>
  z
    .number()
    .positive()
    .transform(clampFrameHeight)
    .optional()
    .describe(
      "A height of the screen's own, in px (200 to 20000), for one that isn't as tall as its page: a phone's first " +
        'screenful, say. Left out, the screen follows its page.',
    );
