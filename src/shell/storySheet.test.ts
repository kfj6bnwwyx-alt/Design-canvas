import { describe, expect, it } from 'vitest';
import { type Board, type FrameModel, type Heading, sizeOf } from '../model/board.ts';
import { MAX_HEADINGS } from '../model/boardParse.ts';
import { boxesOverlap } from '../model/freeSpace.ts';
import { headingBox, MAX_HEADING_TEXT, NAME_ROOM } from '../model/headings.ts';
import { LABEL_SPACE } from '../model/viewport.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import { storyPath } from '../shared/stories.ts';
import { arrangedBoard, tidiedBoard } from './boardMaking.ts';
import { placedGroup, reflowPlaced, withMoves } from './placed.ts';
import { headingRoom, type StoryScreen, storySheet, withStorySheet } from './storySheet.ts';

const story = (component: string, state: string, device = 'Laptop', title = `Forms/${component}`): StoryScreen => ({
  path: storyPath(`forms-${component}--${state}`),
  device,
  name: state,
  title,
});

const screens = [
  story('button', 'primary'),
  story('button', 'hover'),
  story('input', 'empty'),
  story('input', 'filled'),
];

const empty: Board = { frames: [], notes: [], connectors: [] };
const busy: Board = { ...empty, frames: [{ id: 'f1', path: '/', device: 'Laptop', x: 0, y: 0 }] };

const screenBoxes = (frames: FrameModel[]) =>
  frames.map((f) => {
    const s = sizeOf(f, {});
    return { x: f.x, y: f.y - LABEL_SPACE, width: s.width, height: s.height + LABEL_SPACE };
  });

const covered = (b: Board) =>
  (b.headings ?? []).filter((h) => screenBoxes(b.frames).some((box) => boxesOverlap(headingBox(h), box)));

/** The screen each heading stands over: the nearest below it that starts where it does. */
const under = (b: Board, h: Heading) => b.frames.filter((f) => f.x === h.x && f.y > h.y).sort((a, c) => a.y - c.y)[0];

const overOwnRow = (b: Board) => (b.headings ?? []).map((h) => [h.text, under(b, h)?.name]);

describe('storySheet', () => {
  it('names each component once, at the start of its row and clear of the names of screens', () => {
    const sheet = storySheet(busy, {}, screens);
    expect(sheet.headings.map((h) => [h.text, h.size, h.align])).toEqual([
      ['Forms/button', 's', undefined],
      ['Forms/input', 's', undefined],
    ]);
    const [button, , input] = sheet.frames;
    expect(sheet.headings.map((h) => h.x)).toEqual([button.x, input.x]);
    for (const [i, row] of [button, input].entries()) {
      const box = headingBox(sheet.headings[i]);
      expect(box.y + box.height).toBeLessThanOrEqual(row.y - NAME_ROOM);
    }
    expect(covered(withStorySheet(busy, sheet))).toEqual([]);
    expect(input.y).toBeGreaterThan(button.y);
  });

  it('starts the heading at the first screen of its row, whatever order the sizes came in', () => {
    const both = [story('button', 'a', 'Mobile'), story('button', 'a'), story('input', 'b', 'Mobile')];
    const sheet = storySheet(empty, {}, both);
    const [mobile, laptop, other] = sheet.frames;
    expect(laptop.x).toBeLessThan(mobile.x);
    expect(sheet.headings.map((h) => h.x)).toEqual([laptop.x, other.x]);
  });

  it('cuts a long title, and makes no heading of an empty one', () => {
    const long = 'x'.repeat(MAX_HEADING_TEXT + 20);
    const sheet = storySheet(empty, {}, [story('button', 'a', 'Laptop', long), story('input', 'a', 'Laptop', '  ')]);
    expect(sheet.headings.map((h) => h.text)).toEqual(['x'.repeat(MAX_HEADING_TEXT)]);
  });

  it('keeps the title off the screens it makes', () => {
    const [f] = storySheet(empty, {}, [story('button', 'a')]).frames;
    expect(f).not.toHaveProperty('title');
    expect(f.name).toBe('a');
  });

  it('makes no heading for a component that already has a story on the board', () => {
    const before = withStorySheet(empty, storySheet(empty, {}, [story('button', 'primary')]));
    const sheet = storySheet(before, {}, [story('button', 'hover'), story('input', 'empty')]);
    expect(sheet.headings.map((h) => h.text)).toEqual(['Forms/input']);
    expect(sheet.frames).toHaveLength(2);
  });

  it('never adds more screens than the board holds, nor headings', () => {
    const full: Board = {
      ...empty,
      frames: Array.from({ length: MAX_SCREENS - 1 }, (_, i) => ({ ...busy.frames[0], id: `f${i}`, x: i * 1400 })),
    };
    const sheet = storySheet(full, {}, screens);
    expect(sheet.frames).toHaveLength(1);
    expect(sheet.headings).toHaveLength(1);
    expect(storySheet(withStorySheet(full, sheet), {}, screens).frames).toEqual([]);
    const headed: Board = {
      ...empty,
      headings: Array.from({ length: MAX_HEADINGS }, (_, i) => ({
        id: `h${i}`,
        x: 0,
        y: -200 * i,
        text: 'x',
        size: 's' as const,
      })),
    };
    expect(storySheet(headed, {}, screens).headings).toEqual([]);
  });

  it('leaves the board as it was when nothing fits', () => {
    expect(withStorySheet(busy, storySheet(busy, {}, []))).toBe(busy);
  });

  it('keeps each heading over its own row when the board is arranged', () => {
    const board = withStorySheet(busy, storySheet(busy, {}, screens));
    const out = arrangedBoard(board, {}, { by: 'page' }, () => {});
    expect(overOwnRow(out)).toEqual([
      ['Forms/button', 'primary'],
      ['Forms/input', 'empty'],
    ]);
    expect(covered(out)).toEqual([]);
  });

  it('keeps the components in their order through Tidy up, each heading over its own row', () => {
    const three = [
      story('select', 'closed', 'Mobile'),
      story('button', 'primary'),
      story('button', 'hover'),
      story('input', 'empty'),
      story('input', 'empty', 'Mobile'),
    ];
    const board = withStorySheet(busy, storySheet(busy, {}, three));
    const names = (b: Board) =>
      [...(b.headings ?? [])].sort((a, c) => a.y - c.y).map((h) => [h.text, under(b, h)?.name]);
    const out = tidiedBoard(board, {});
    expect(names(out)).toEqual(names(board));
    expect(names(out).map(([text]) => text)).toEqual(['Forms/select', 'Forms/button', 'Forms/input']);
    expect(covered(out)).toEqual([]);
    expect(tidiedBoard(out, {})).toEqual(out);
  });

  it('keeps each heading over its own row when the pages turn out taller', () => {
    const sheet = storySheet(busy, {}, screens);
    const board = withStorySheet(busy, sheet);
    const group = placedGroup(
      { kind: 'grid', request: { by: 'page' } },
      sheet.frames,
      {},
      0,
      undefined,
      sheet.origin,
      sheet.riding,
    );
    // Each heading's row, and how far over it the heading stands.
    const rows = sheet.headings.map((h) => under(board, h).id);
    const gaps = (on: Board) =>
      sheet.headings.map((h, i) => {
        const now = on.headings?.find((n) => n.id === h.id) as Heading;
        const top = on.frames.find((f) => f.id === rows[i]) as FrameModel;
        return top.y - (now.y + headingBox(now).height);
      });
    const tall = Object.fromEntries([[sheet.frames[0].id, { width: 1280, height: 3000 }]]);
    const out = withMoves(board, reflowPlaced([group], board, tall, 1).moves);
    const [button, , input] = out.frames.slice(1);
    expect(input.y).toBeGreaterThan(button.y + 3000);
    expect(gaps(out)).toEqual(gaps(board));
    expect(covered(out)).toEqual([]);
  });
});

describe('headingRoom', () => {
  it('reaches from a screen to the top of the heading over it', () => {
    const sheet = storySheet(empty, {}, screens);
    for (const heading of sheet.headings) {
      const frame = under(withStorySheet(empty, sheet), heading);
      const room = headingRoom(frame);
      expect([room.x, room.y, room.y + room.height]).toEqual([frame.x, heading.y, frame.y]);
    }
  });
});
