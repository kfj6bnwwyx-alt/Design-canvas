import { describe, expect, it } from 'vitest';
import type { FrameModel, Heading, Note } from '../model/board.ts';
import type { Clip } from './boardClipboard.ts';
import { clipFromHtml, clipHtml, clipPayload, clipText, OTHER_PROJECT, readClipPayload } from './clipTransfer.ts';

const frame: FrameModel = { id: 'f_a', path: '/orders', device: 'Laptop', x: 10, y: 20, name: 'Orders' };
const note: Note = { id: 'n_a', x: 0, y: 0, runs: [{ text: 'Check ' }, { text: 'this', bold: true }] };
const heading: Heading = { id: 'h_a', x: 0, y: 0, text: 'Flow', sub: 'Checkout', size: 'm' };
const clips: Clip[] = [
  { kind: 'frame', frame, size: { width: 1280, height: 800 } },
  { kind: 'note', note, height: 140 },
  { kind: 'heading', heading },
];

describe('clipText', () => {
  it("is a screen's page, a note's words, a heading's text", () => {
    expect(clips.map(clipText)).toEqual(['/orders', 'Check this', 'Flow\nCheckout']);
  });
});

describe('clipPayload and readClipPayload', () => {
  it('carry a copy of each kind back through the same project', () => {
    for (const clip of clips) {
      const { json } = clipPayload(clip, 'abc123');
      const read = readClipPayload(json, 'abc123');
      expect(read).toMatchObject({ clip: { kind: clip.kind } });
    }
    const { json } = clipPayload(clips[0], 'abc123');
    expect(readClipPayload(json, 'abc123')).toEqual({ clip: clips[0], at: expect.any(Number) });
  });

  it("pastes another project's note but not its screen, and says why", () => {
    expect(readClipPayload(clipPayload(clips[1], 'abc123').json, 'other')).toMatchObject({ clip: { kind: 'note' } });
    expect(readClipPayload(clipPayload(clips[2], 'abc123').json, 'other')).toMatchObject({ clip: { kind: 'heading' } });
    expect(readClipPayload(clipPayload(clips[0], 'abc123').json, 'other')).toMatchObject({ refused: OTHER_PROJECT });
    expect(readClipPayload(clipPayload(clips[0], 'abc123').json, null)).toMatchObject({ refused: OTHER_PROJECT });
  });

  it('carries no path of the machine', () => {
    expect(clipPayload(clips[0], 'abc123').json).not.toContain('/Users');
  });

  it('reads nothing that is not ours or does not read as a saved board does', () => {
    const bad = (o: object) => JSON.stringify({ canvas: 'clip', version: 1, project: 'p', ...o });
    for (const text of [
      '',
      'hello',
      '[]',
      '{"canvas":"other"}',
      bad({ kind: 'frame', frame: { ...frame, path: 'https://example.com' }, size: { width: 1, height: 1 } }),
      bad({ kind: 'frame', frame: { ...frame, x: 1e12 }, size: { width: 1, height: 1 } }),
      bad({ kind: 'frame', frame, size: { width: -1, height: 1 } }),
      bad({ kind: 'note', note: { id: 'n_a', x: 0 }, height: 10 }),
      bad({ kind: 'note', note, height: 'tall' }),
      bad({ kind: 'heading', heading: { ...heading, text: '' } }),
      bad({ kind: 'other' }),
      JSON.stringify({ canvas: 'clip', version: 2, project: 'p', kind: 'heading', heading }),
    ]) {
      expect(readClipPayload(text, 'p')).toBeNull();
    }
  });

  it('refuses text too long to be a copy', () => {
    expect(readClipPayload(` ${'x'.repeat(300_000)}`, 'p')).toBeNull();
  });
});

describe('the html part of a copy', () => {
  it('carries the copy through and back, with other words around it, and never in the words', () => {
    const json = JSON.stringify({ canvas: 'clip', text: 'é “quoted” <b>' });
    const html = clipHtml(json, 'a <b> & "c"');
    expect(html).not.toContain('<b>');
    expect(clipFromHtml(`<meta charset="utf-8">${html}`)).toBe(json);
  });
  it('finds nothing in html that carries no copy or a broken one', () => {
    expect(clipFromHtml('<p>hello</p>')).toBe('');
    expect(clipFromHtml('<span data-canvas-clip="%%%">x</span>')).toBe('');
    expect(clipFromHtml('<span data-canvas-clip="/w==">x</span>')).toBe('');
  });
});
