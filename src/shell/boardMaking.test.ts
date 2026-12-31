import { describe, expect, it, vi } from 'vitest';
import { type Board, type FrameModel, NOTE_SIZE } from '../model/board.ts';
import { noteBox } from '../model/freeSpace.ts';
import { LABEL_SPACE } from '../model/viewport.ts';
import { arrangedBoard, docAt, noteNear, screensAdded, sizesAdded } from './boardMaking.ts';

const frame = (id: string, x: number, y: number, path = `/${id}`): FrameModel => ({
  id,
  path,
  device: 'Desktop',
  x,
  y,
});
const board = (frames: FrameModel[]): Board => ({ frames, notes: [], connectors: [] });
const sizes = { a: { width: 100, height: 100 }, b: { width: 100, height: 100 } };

describe('noteNear', () => {
  it('puts a note where it was wanted when nothing is there', () => {
    const note = noteNear(board([]), {}, 40, 60);
    expect(note.x).toBe(40);
    expect(note.y).toBe(60);
  });

  it('moves a note off a screen it would sit on', () => {
    const b = board([frame('a', 0, 0)]);
    const note = noteNear(b, sizes, 10, 10);
    // The spot wanted is inside the screen, so the note is somewhere else.
    expect([note.x, note.y]).not.toEqual([10, 10]);
  });
});

describe('noteNear with the board in view', () => {
  it('keeps note after note in sight round a short screen, none across its edge', () => {
    // A screen at its page's height: the middle of the view, where a note is wanted, is on its bottom edge.
    const b = board([frame('a', 0, 0)]);
    const short = { a: { width: 1280, height: 470 } };
    const view = { area: { x: -200, y: -110, width: 1280, height: 920 }, z: 0.84 };
    for (let i = 0; i < 6; i++) {
      const note = noteNear(b, short, 335, 400, view);
      b.notes.push(note);
      const box = noteBox(note, NOTE_SIZE.height);
      expect(box.y + box.height).toBeLessThanOrEqual(view.area.y + view.area.height);
      const onPage = box.y >= 0 && box.y + box.height <= 470;
      expect(onPage || box.y >= 470 || box.y + box.height <= -LABEL_SPACE).toBe(true);
    }
  });
});

describe('docAt', () => {
  it('makes a card for the document at the wanted spot on an empty board', () => {
    const doc = docAt(board([]), {}, 30, 50, 'plan');
    expect(doc.slug).toBe('plan');
    expect(doc.x).toBe(30);
    expect(doc.y).toBe(50);
  });
});

describe('screensAdded', () => {
  it('places the screens and says where they went', () => {
    const track = vi.fn();
    const made = screensAdded(board([]), {}, [{ path: '/one', device: 'Desktop' }], track);
    expect(made).toHaveLength(1);
    expect(made[0].path).toBe('/one');
    expect(track).toHaveBeenCalledWith(made, expect.objectContaining({ x: expect.any(Number) }));
  });
});

describe('sizesAdded', () => {
  it('lays a row of other sizes beside the source and says so', () => {
    const track = vi.fn();
    const source = frame('a', 0, 0);
    const row = sizesAdded(board([source]), source, ['Mobile'], sizes, track);
    expect(row.frames).toHaveLength(1);
    expect(row.frames[0].device).toBe('Mobile');
    expect(track).toHaveBeenCalledWith(row.frames, source);
  });
});

describe('arrangedBoard', () => {
  it('lays the screens out and says where they went, keeping everything else', () => {
    const track = vi.fn();
    const b = board([frame('a', 500, 500), frame('b', 0, 0)]);
    const out = arrangedBoard(b, sizes, { by: 'page' }, track);
    expect(out.frames.map((f) => f.id).sort()).toEqual(['a', 'b']);
    expect(out.notes).toBe(b.notes);
    expect(track).toHaveBeenCalledWith(out.frames, expect.anything(), { riders: [], at: {} });
  });
});
