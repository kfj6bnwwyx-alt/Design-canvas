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

  it('drops a line the other tab drew from a step that has no thing for its end', () => {
    const early = boardOf([frame('a', 0)]);
    const mine = boardOf([frame('a', 0), frame('f', 0)]);
    const line = { id: 'c1', from: { item: 'f' }, to: { item: 'a' }, arrow: 'end' as const, dash: false };
    const free = { id: 'c2', from: { x: 1, y: 2 }, to: { item: 'a' }, arrow: 'end' as const, dash: false };
    const theirs: Board = { ...mine, connectors: [line, free] };
    const out = withChangeCarried<Step>(mine, theirs)({ past: [step(early, 1)], present: step(mine, 2), future: [] });
    expect(out.present.board.connectors.map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(out.past[0].board.connectors.map((c) => c.id)).toEqual(['c2']);
  });

  it('makes one step of steps the carrying made alike, so no undo changes nothing', () => {
    const was = boardOf([frame('a', 0)]);
    const mine = boardOf([frame('a', 5)]);
    const theirs = boardOf([frame('a', 40)]);
    const h = { past: [step(was, 1), step(was, 1)], present: step(mine, 1), future: [step(was, 1)] };
    const out = withChangeCarried<Step>(mine, theirs)(h);
    expect(out.past).toEqual([]);
    expect(out.future).toEqual([]);
    expect(xs(out.present.board)).toEqual(['a@40']);
  });

  it('keeps a step for a change of this tab’s own that was saved but not yet recorded', () => {
    const recorded = boardOf([frame('a', 0)]);
    const mine = boardOf([frame('a', 0), frame('b', 0)]);
    const theirs = boardOf([frame('a', 0), frame('b', 0)], [note('n1')]);
    const h = { past: [], present: step(recorded, 1), future: [step(recorded, 2)] };
    const out = withChangeCarried<Step>(mine, theirs)(h);
    expect(xs(out.past[0].board)).toEqual(['a@0']);
    expect(out.past[0].board.notes.map((n) => n.id)).toEqual(['n1']);
    expect(xs(out.present.board)).toEqual(['a@0', 'b@0']);
    expect(out.future).toEqual([]);
  });

  it('leaves a step alone when nothing differs, and does not give a board documents it never had', () => {
    const a = boardOf([frame('a', 0)]);
    const out = withChangeCarried<Step>(a, a)({ past: [step(a, 1)], present: step(a, 2), future: [] });
    expect(out.past[0].board).toEqual(a);
    expect('docs' in out.past[0].board).toBe('docs' in a);
  });
});
