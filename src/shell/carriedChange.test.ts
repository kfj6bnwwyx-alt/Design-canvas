import { describe, expect, it } from 'vitest';
import { type Board, defaultBoard, type FrameModel } from './board.ts';
import { withChangeCarried } from './carriedChange.ts';

const base = defaultBoard('http://localhost:3000');
const frame = (id: string, x: number): FrameModel => ({ ...base.frames[0], id, x });
const note = (id: string) => ({ id, x: 0, y: 0, runs: [] });
const boardOf = (frames: FrameModel[], notes = [] as Board['notes']): Board => ({ ...base, frames, notes });
type Step = { board: Board; n: number };
const step = (board: Board, n: number): Step => ({ board, n });
const xs = (b: Board) => b.frames.map((f) => `${f.id}@${f.x}`);

describe('withChangeCarried', () => {
  it('puts what another tab added in every step, and the new board in the present', () => {
    const a = boardOf([frame('a', 0)]);
    const mine = boardOf([frame('a', 5)]);
    const theirs = boardOf([frame('a', 5)], [note('n1')]);
    const h = { past: [step(a, 1)], present: step(mine, 2), future: [step(a, 3)] };
    const out = withChangeCarried<Step>(mine, theirs)(h);
    expect(out.present).toEqual(step(theirs, 2));
    expect(out.past[0].board.notes.map((n) => n.id)).toEqual(['n1']);
    expect(out.future[0].board.notes.map((n) => n.id)).toEqual(['n1']);
    expect(xs(out.past[0].board)).toEqual(['a@0']);
    expect(out.past[0].n).toBe(1);
  });

  it("keeps this tab's own earlier steps: undo still goes back to what it changed", () => {
    const a = boardOf([frame('a', 0), frame('b', 0)]);
    const mine = boardOf([frame('a', 0), frame('b', 9)]);
    const theirs = boardOf([frame('a', 0), frame('b', 9), frame('c', 0)]);
    const out = withChangeCarried<Step>(mine, theirs)({ past: [step(a, 1)], present: step(mine, 2), future: [] });
    expect(xs(out.past[0].board)).toEqual(['a@0', 'b@0', 'c@0']);
  });

  it('takes off what the other tab deleted, and puts its changes to a thing in every step that has it', () => {
    const early = boardOf([frame('a', 0)]);
    const mine = boardOf([frame('a', 0), frame('b', 0)], [note('n1')]);
    const theirs = boardOf([frame('a', 40)]);
    const out = withChangeCarried<Step>(
      mine,
      theirs,
    )({ past: [step(early, 1), step(mine, 2)], present: step(mine, 3), future: [] });
    expect(xs(out.past[0].board)).toEqual(['a@40']);
    expect(xs(out.past[1].board)).toEqual(['a@40']);
    expect(out.past[1].board.notes).toEqual([]);
  });

  it('leaves a step alone when nothing differs, and does not give a board documents it never had', () => {
    const a = boardOf([frame('a', 0)]);
    const out = withChangeCarried<Step>(a, a)({ past: [step(a, 1)], present: step(a, 2), future: [] });
    expect(out.past[0].board).toEqual(a);
    expect('docs' in out.past[0].board).toBe('docs' in a);
  });
});
