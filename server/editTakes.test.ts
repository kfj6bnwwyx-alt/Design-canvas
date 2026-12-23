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
