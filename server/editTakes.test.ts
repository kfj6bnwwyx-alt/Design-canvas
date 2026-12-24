import { describe, expect, it } from 'vitest';
import { EditTakes, isRunTaker, runTaker, TAKE_LASTS } from './editTakes.ts';

const run = runTaker('r1');
const other = { id: 's1', name: 'another connected session' };

function takes() {
  let at = 1000;
  return { takes: new EditTakes(() => at), pass: (ms: number) => (at += ms) };
}

describe('who has a sent edit', () => {
  it('goes to whoever asks first, and the other is told who has it', () => {
    const { takes: t } = takes();
    expect(t.take('e_1', run)).toBeUndefined();
    expect(t.take('e_1', other)).toMatchObject({ by: run, since: 1000 });
    expect(t.take('e_1', run)).toBeUndefined();
  });

  it('lapses when its holder is not heard from, and not while it is', () => {
    const { takes: t, pass } = takes();
    t.take('e_1', other);
    t.take('e_2', other);
    pass(TAKE_LASTS - 1);
    t.heard(other);
    pass(TAKE_LASTS - 1);
    expect(t.heldFrom('e_2', run)).toBeDefined();
    pass(1);
    expect(t.take('e_1', run)).toBeUndefined();
    expect(t.heldFrom('e_1', other)).toMatchObject({ by: run });
  });

  it('is free once released, one edit or all of a holder', () => {
    const { takes: t } = takes();
    t.take('e_1', run);
    t.take('e_2', run);
    t.take('e_3', other);
    t.release('e_1');
    expect(t.take('e_1', other)).toBeUndefined();
    t.releaseAll(run);
    expect(t.heldFrom('e_2', other)).toBeUndefined();
    expect(t.heldFrom('e_3', run)).toBeDefined();
  });
});

describe('two runs from the board', () => {
  const second = runTaker('r2');

  it('are each a taker of their own, told apart from any session', () => {
    expect(run.id).not.toBe(second.id);
    expect([run, second, other].map((t) => isRunTaker(t.id))).toEqual([true, true, false]);
  });

  it('do not share what one took, and one ending frees only its own', () => {
    const { takes: t } = takes();
    expect(t.take('e_1', run)).toBeUndefined();
    expect(t.take('e_1', second)).toMatchObject({ by: run });
    expect(t.take('e_2', second)).toBeUndefined();
    t.releaseAll(run);
    expect(t.heldFrom('e_1', other)).toBeUndefined();
    expect(t.heldFrom('e_2', other)).toMatchObject({ by: second });
  });

  it('cannot claim each other’s takes by their code, nor can a session', () => {
    const { takes: t } = takes();
    t.take('e_1', run);
    for (const as of [second, other]) {
      t.resume(run.id, as);
      expect(t.heldFrom('e_1', as)).toMatchObject({ by: run });
    }
  });
});

describe('what the board is told of the takes', () => {
  it('lists those that hold, hears every change, and never resumes the run’s', () => {
    let at = 1000;
    const takes = new EditTakes(() => at);
    let changes = 0;
    takes.onChange(() => changes++);
    takes.take('e_1', { id: 's1', name: 'a connected session' });
    takes.take('e_2', run);
    expect(takes.holders(['e_1', 'e_2', 'e_3']).map((h) => h.by.id)).toEqual(['s1', run.id]);
    takes.resume(run.id, { id: 's2', name: 'a connected session' });
    expect(takes.holders(['e_2'])[0].by.id).toBe(run.id);
    takes.resume('s1', { id: 's2', name: 'a connected session' });
    expect(takes.holders(['e_1'])[0].by.id).toBe('s2');
    expect(changes).toBeGreaterThanOrEqual(3);
    at += TAKE_LASTS;
    expect(takes.holders(['e_1', 'e_2'])).toEqual([]);
  });
});
