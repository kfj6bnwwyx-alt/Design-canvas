/** The version of the list in `.canvas/tracked-edits.json` that this canvas reads and writes. */
export const EDITS_VERSION = 1;

/** The header that carries the revision of the edits kept in `.canvas/tracked-edits.json` with them (server/trackedEdits.ts). */
export const TRACKED_REVISION = 'x-canvas-edits-revision';

/** A file of the edits kept aside in `.canvas/`: `tracked-edits.json.unreadable`, `...json.2.unreadable`. */
export const KEPT_EDITS = /^\.canvas\/tracked-edits\.json(\.\d+)?\.unreadable$/;

/** What the canvas tells the tabs about an edits file it can't read (the `edits-file` event). */
export type EditsFileSaying = { kind: 'unreadable' } | { kind: 'readable' } | { kind: 'kept'; kept: string };
