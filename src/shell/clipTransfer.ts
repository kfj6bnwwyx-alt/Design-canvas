// The board's clipboard as it crosses the system clipboard: a screen, note or heading copied (⌘C) is written beside
// plain text in a format of our own, and read back by a paste (⌘V) in another tab, or after a reload. Only our format
// is read, through the parsers a saved board goes through, and only while the person pressed the key: the browser's
// `copy` and `paste` events give it, so nothing asks for permission and nothing reads the clipboard by itself.

import type { Heading, Note } from '../model/board.ts';
import { readFrame, readHeading, readNote } from '../model/boardParse.ts';
import type { Size } from '../model/viewport.ts';
import { isObject } from '../shared/guards.ts';
import type { Clip } from './boardClipboard.ts';

/** The format in the system clipboard that only the canvas writes and reads. */
export const CLIP_TYPE = 'application/x-canvas-clip';

const VERSION = 1;
const MAX_SIZE = 100_000;
const MAX_JSON = 200_000;

/** Why a screen copied in another project's canvas isn't pasted. */
export const OTHER_PROJECT = "That screen was copied in another project's canvas, so it can't be pasted here.";

const sizeOf = (v: unknown): Size | null => {
  if (!isObject(v)) return null;
  const { width, height } = v;
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= MAX_SIZE;
  return ok(width) && ok(height) ? { width, height } : null;
};

const noteText = (note: Note): string => note.runs.map((r) => r.text).join('');
const headingText = (h: Heading): string => [h.text, h.sub].filter(Boolean).join('\n');

/** The words that go with a copy for whatever else it is pasted into: a note's text, a screen's page, a heading. */
export function clipText(clip: Clip): string {
  if (clip.kind === 'frame') return clip.frame.path;
  return clip.kind === 'note' ? noteText(clip.note) : headingText(clip.heading);
}

/**
 * Chrome keeps a custom format written by a `copy` event apart from one the clipboard API writes, and the plain text is
 * the only part both see; so the copy also rides in a `text/html` part, which both sides read: a span saying the same words,
 * with the copy in a data attribute. Pasted as rich text elsewhere it is only those words. Never in the plain text.
 */
const HTML_ATTRIBUTE = 'data-canvas-clip';

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function toBase64(text: string): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(data: string): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

/** The `text/html` part of a copy: `text` as a span carrying `json`. */
export const clipHtml = (json: string, text: string): string =>
  `<span ${HTML_ATTRIBUTE}="${toBase64(json)}">${escapeHtml(text)}</span>`;

/** The copy a `text/html` part carries, as untrusted text for `readClipPayload`; '' when it carries none. */
export function clipFromHtml(html: string): string {
  const found = new RegExp(`${HTML_ATTRIBUTE}="([A-Za-z0-9+/=]{1,${MAX_JSON * 2}})"`).exec(html);
  return (found && fromBase64(found[1])) || '';
}

/**
 * What a copy puts on the system clipboard: our format and plain text. `project` is the canvas's mark of the project, and
 * `at` when the copy was made, so a paste can tell it is older than one that never reached the clipboard.
 */
export function clipPayload(clip: Clip, project: string | null, at = Date.now()): { json: string; text: string } {
  const body =
    clip.kind === 'frame'
      ? { kind: 'frame', frame: clip.frame, size: clip.size }
      : clip.kind === 'note'
        ? { kind: 'note', note: clip.note, height: clip.height }
        : { kind: 'heading', heading: clip.heading };
  return { json: JSON.stringify({ canvas: 'clip', version: VERSION, project, at, ...body }), text: clipText(clip) };
}

/**
 * What a paste found: a clip to paste, or a reason one that is ours can't be, or nothing of ours. `at` is when it was
 * copied, 0 if it doesn't say.
 */
export type ClipRead = (({ clip: Clip } | { refused: string }) & { at: number }) | null;

function readBody(data: Record<string, unknown>): Clip | null {
  if (data.kind === 'frame') {
    const frame = readFrame(data.frame);
    const size = sizeOf(data.size);
    return frame && size ? { kind: 'frame', frame, size } : null;
  }
  if (data.kind === 'note') {
    const note = readNote(data.note);
    const height = typeof data.height === 'number' && data.height > 0 && data.height <= MAX_SIZE ? data.height : null;
    return note && height !== null ? { kind: 'note', note, height } : null;
  }
  if (data.kind === 'heading') {
    const heading = readHeading(data.heading);
    return heading ? { kind: 'heading', heading } : null;
  }
  return null;
}

/**
 * What our format says, read as untrusted text. A screen from another project's canvas is refused, since its page may
 * not exist here; a note or heading is only words and goes. Anything that isn't ours or doesn't read is nothing.
 */
export function readClipPayload(json: string, project: string | null): ClipRead {
  if (!json || json.length > MAX_JSON) return null;
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isObject(data) || data.canvas !== 'clip' || data.version !== VERSION) return null;
  const clip = readBody(data);
  if (!clip) return null;
  const mine = typeof data.project === 'string' && data.project === project;
  const at = typeof data.at === 'number' && Number.isFinite(data.at) ? data.at : 0;
  return clip.kind === 'frame' && !mine ? { refused: OTHER_PROJECT, at } : { clip, at };
}
