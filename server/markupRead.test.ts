import { describe, expect, it } from 'vitest';
import { MarkupReader } from './markupRead.ts';

/** Where the markup at the start of `html` ends, fed in `pieces` of it, and its tag; -1 when it never does. */
function read(pieces: string[]) {
  const reader = new MarkupReader();
  for (const piece of pieces) {
    const end = reader.push(piece);
    if (end !== -1) return { end, tag: reader.markup().tag };
  }
  return { end: -1, tag: reader.markup().tag };
}

describe('MarkupReader', () => {
  it.each([
    ['<head>', 6, 'head'],
    ['<HTML lang=en>', 14, 'html'],
    ['<html a=">" b=\'>\'>x', 18, 'html'],
    ['<html a = ">" >x', 15, 'html'],
    ['<html a=b>c>', 10, 'html'],
    ['<html a="x', -1, 'html'],
    ['<html a ', -1, 'html'],
    ['<html/a=">">', 12, 'html'],
    ['<html ="a>"b>', 10, 'html'],
    ['<headers>', 9, 'heade'],
    ['</p a=">">', 10, undefined],
    ['</ x>', 5, undefined],
    ['<!-->x', 5, undefined],
    ['<!--->x', 6, undefined],
    ['<!-- a -- b --!>x', 16, undefined],
    ['<!-- > -->x', 10, undefined],
    ['<!doctype html>', 15, undefined],
    ['<?xml?>', 7, undefined],
    ['<>', 1, undefined],
    ['< p>', 1, undefined],
    ['<!--', -1, undefined],
  ])('%s ends at %i, split anywhere', (html, end, tag) => {
    for (let at = 0; at <= html.length; at++) {
      expect(read([html.slice(0, at), html.slice(at)])).toEqual({ end, tag });
    }
    expect(read([...html])).toEqual({ end, tag });
  });

  it('holds none of what it reads', () => {
    const reader = new MarkupReader();
    reader.push('<html');
    for (let i = 0; i < 1000; i++) reader.push(' a=">"');
    expect(JSON.stringify(reader).length).toBeLessThan(200);
  });
});
