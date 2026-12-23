import { describe, expect, it } from 'vitest';
import { EditTakes, RUN_TAKER, TAKE_LASTS } from './editTakes.ts';

const other = { id: 's1', name: 'another connected session' };

function takes() {
  let at = 1000;
  return { takes: new EditTakes(() => at), pass: (ms: number) => (at += ms) };
}

describe('who has a sent edit', () => {
  it('goes to whoever asks first, and the other is told who has it', () => {
    const { takes: t } = takes();
    expect(t.take('e_1', RUN_TAKER)).toBeUndefined();
    expect(t.take('e_1', other)).toMatchObject({ by: RUN_TAKER, since: 1000 });
    expect(t.take('e_1', RUN_TAKER)).toBeUndefined();
  });

  it('lapses when its holder is not heard from, and not while it is', () => {
    const { takes: t, pass } = takes();
    t.take('e_1', other);
    t.take('e_2', other);
    pass(TAKE_LASTS - 1);
    t.heard(other);
    pass(TAKE_LASTS - 1);
    expect(t.heldFrom('e_2', RUN_TAKER)).toBeDefined();
    pass(1);
    expect(t.take('e_1', RUN_TAKER)).toBeUndefined();
    expect(t.heldFrom('e_1', other)).toMatchObject({ by: RUN_TAKER });
  });

  it('is free once released, one edit or all of a holder', () => {
    const { takes: t } = takes();
    t.take('e_1', RUN_TAKER);
    t.take('e_2', RUN_TAKER);
    t.take('e_3', other);
    t.release('e_1');
    expect(t.take('e_1', other)).toBeUndefined();
    t.releaseAll(RUN_TAKER);
    expect(t.heldFrom('e_2', other)).toBeUndefined();
    expect(t.heldFrom('e_3', RUN_TAKER)).toBeDefined();
  });
});

describe('what the board is told of the takes', () => {
  it('lists those that hold, hears every change, and never resumes the run’s', () => {
    let at = 1000;
    const takes = new EditTakes(() => at);
    let changes = 0;
    takes.onChange(() => changes++);
    takes.take('e_1', { id: 's1', name: 'a connected session' });
    takes.take('e_2', RUN_TAKER);
    expect(takes.holders(['e_1', 'e_2', 'e_3']).map((h) => h.by.id)).toEqual(['s1', 'run']);
    takes.resume(RUN_TAKER.id, { id: 's2', name: 'a connected session' });
    expect(takes.holders(['e_2'])[0].by.id).toBe('run');
    takes.resume('s1', { id: 's2', name: 'a connected session' });
    expect(takes.holders(['e_1'])[0].by.id).toBe('s2');
    expect(changes).toBeGreaterThanOrEqual(3);
    at += TAKE_LASTS;
    expect(takes.holders(['e_1', 'e_2'])).toEqual([]);
  });
});
