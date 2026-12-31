import fs from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseBoard } from '../model/boardParse.ts';
import { draftSlug } from '../shared/drafts.ts';
import { outlineOf } from './outline.ts';
import { stepsOf } from './steps.ts';

// The example board on the docs site (scripts/exampleBoard.ts), which is there to show step through.

const HERE = 'fixtures/example-shop';
const saved = JSON.parse(fs.readFileSync(`${HERE}/canvas/board.json`, 'utf8'));

describe('the example board', () => {
  const board = parseBoard(saved);

  test('everything in the file is on the board', () => {
    for (const list of ['frames', 'headings', 'notes', 'connectors'] as const) {
      expect(board?.[list]).toHaveLength(saved[list].length);
    }
  });

  test('its screens step through in order, three under each heading', () => {
    const steps = stepsOf(outlineOf(board!));
    expect(steps.map((s) => [s.group, s.label])).toEqual([
      ['Browse', 'Home'],
      ['Browse', 'All pieces'],
      ['Browse', 'Everyday mug'],
      ['Buy', 'Basket'],
      ['Buy', 'Checkout'],
      ['Buy', 'Order placed'],
      ['After the order', 'Your orders'],
      ['After the order', 'One order'],
      ['After the order', 'Order again'],
    ]);
  });

  test('every screen has its page', () => {
    for (const { path } of board!.frames) {
      const slug = draftSlug(path);
      expect(fs.existsSync(slug ? `${HERE}/canvas/drafts/${slug}.html` : `${HERE}/site${path}`), path).toBe(true);
    }
  });
});
