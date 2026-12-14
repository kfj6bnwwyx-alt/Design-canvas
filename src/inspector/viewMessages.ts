import type { ShellMessage } from '../shared/protocol.ts';

/**
 * What a published board may ask of the inspector that only reads: pointing, selecting, commenting, following pins
 * and sizing the frame. Nothing that changes the page or reads it for anything but the person looking. A list of
 * what's allowed rather than what isn't, so a message added to the protocol later is ignored here until it's added.
 */
const READING: ReadonlySet<ShellMessage['type']> = new Set<ShellMessage['type']>([
  'set-mode',
  'select',
  'select-parent',
  'select-child',
  'deselect',
  'track-pins',
  'fit-height',
  'set-motion',
  // Only says the board is being wheeled, so a pan carries on across an open screen.
  'board-wheel',
  // Only says whether the board chose the screen, so a plain wheel scrolls in it rather than panning.
  'set-focus',
  // Only does what a click in the current tool does, at a point it checks: a press the page never heard.
  'press-at',
]);

/** Whether a message from a published board is one the inspector that only reads acts on. */
export const isReadingMessage = (msg: ShellMessage): boolean => READING.has(msg.type);
