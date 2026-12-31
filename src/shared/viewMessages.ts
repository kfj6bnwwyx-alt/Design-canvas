import type { ShellMessage } from './protocol.ts';

/**
 * What a published board may ask of the inspector that only reads: pointing, selecting, commenting, following pins
 * and sizing the frame. Nothing that changes the page or reads it for anything but the person looking. A list of
 * what's allowed rather than what isn't, so a message added to the protocol later is ignored here until it's added.
 */
export const READING: ReadonlySet<ShellMessage['type']> = new Set<ShellMessage['type']>([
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
]);

const SNAPSHOT_ONLY: ReadonlySet<ShellMessage['type']> = new Set<ShellMessage['type']>([
  'press-at',
  'link-at',
  'select-anchored',
  'show-similar',
  // What it describes goes where a live page's does; a published draft has what is private left out already.
  'leave-out',
]);

/**
 * Whether a message from a board is one the inspector that only reads acts on. `press-at` is a last-seen snapshot's
 * alone (`snapshotPage`: the server marked this page's tag), as are `link-at`, `show-similar` and `select-anchored`,
 * which picks again what was picked on the snapshot this one replaced: it picks at a point with nobody pointing, which a
 * published draft or a person's site must not let a board do (`describe-at` is left out for the same reason), and a
 * published board has no such control.
 */
export const isReadingMessage = (msg: ShellMessage, snapshotPage = false): boolean =>
  READING.has(msg.type) || (snapshotPage && SNAPSHOT_ONLY.has(msg.type));
