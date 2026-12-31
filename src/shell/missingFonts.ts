// Which fonts each draft's screen says it is drawn without (src/inspector/missingFonts.ts): a page's own word, shown as
// text about its own screen.

import { frameStore } from './frameStore.ts';

export const missingFonts = frameStore<string[]>();

/** A page has said which; none once they have all loaded. */
export const fontsMissing = (frameId: string, fonts: string[]): void =>
  missingFonts.set(frameId, fonts.length ? fonts : null);

/** What is said of them, on the mark in the screen's name bar. */
export const missingText = (fonts: readonly string[]): string =>
  `Drawn without ${fonts.join(', ')}, which couldn’t be loaded here. Other letters stand in for ${fonts.length === 1 ? 'it' : 'them'}.`;
