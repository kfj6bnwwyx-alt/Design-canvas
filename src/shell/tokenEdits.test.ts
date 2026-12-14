import { describe, expect, it } from 'vitest';
import { ctx } from './editFixtures.ts';
import { changeKey } from './edits.ts';
import { chooseVersion, forkEdits, undecided } from './editVersions.ts';
import { recordToken, sameText, tokenEdit, tokenEdits, tokenNameOf, tokenValueOf } from './tokenEdits.ts';

const change = (to: string, over = {}) => ({ name: '--brand', from: '#111111', to, ...over });

describe('recordToken', () => {
  it('makes one edit for the token: its name as the change’s prop, and no element', () => {
    const [t] = recordToken([], change('#ff0000', { declaredIn: ['style.css'] }), ctx());
    expect(t).toMatchObject({ frameId: '', elementId: 'token:--brand', group: '' });
    expect(t.edit).toMatchObject({
      token: { name: '--brand', declaredIn: ['style.css'] },
      changes: [{ prop: '--brand', from: '#111111', to: '#ff0000' }],
      status: 'pending',
    });
    expect(t.edit.element).toBeUndefined();
    expect(t.values[changeKey('--brand', null)]).toEqual({ from: '#111111', to: '#ff0000' });
  });

  it('moves the same edit on, keeping the first value the page had and its id', () => {
    const first = recordToken([], change('#ff0000'), ctx());
    const next = recordToken(first, change('#00ff00', { from: '#ff0000' }), ctx());
    expect(next).toHaveLength(1);
    expect(next[0].edit.id).toBe(first[0].edit.id);
    expect(next[0].edit.changes).toEqual([{ prop: '--brand', from: '#111111', to: '#00ff00' }]);
  });

  it('keeps where the token is declared when a later change does not say', () => {
    const first = recordToken([], change('#ff0000', { declaredIn: ['a.css'] }), ctx());
    const next = recordToken(first, change('#00ff00'), ctx());
    expect(next[0].edit.token?.declaredIn).toEqual(['a.css']);
  });

  it('drops the edit when the value goes back to what the page had', () => {
    const first = recordToken([], change('#ff0000'), ctx());
    expect(recordToken(first, change('#111111'), ctx())).toEqual([]);
    expect(recordToken(first, change(' #111111 '), ctx())).toEqual([]);
  });

  it('is the same list for no change at all, and for a name that is no token', () => {
    expect(recordToken([], change('#111111'), ctx())).toEqual([]);
    const list = recordToken([], change('#ff0000'), ctx());
    expect(recordToken(list, { name: 'brand', from: 'a', to: 'b' }, ctx())).toBe(list);
  });

  it('keeps each token apart', () => {
    const list = recordToken(recordToken([], change('red'), ctx()), { name: '--gap', from: '4px', to: '8px' }, ctx());
    expect(list.map(tokenNameOf)).toEqual(['--brand', '--gap']);
    expect(tokenEdit(list, '--gap')?.edit.changes[0].to).toBe('8px');
    expect(tokenEdits(list)).toHaveLength(2);
    expect(tokenValueOf(list[1])).toBe('8px');
  });
});

describe('recordToken with a declaration the page could read', () => {
  const declared = (to: string, over = {}) => change(to, { from: 'var(--blue-500)', computed: '#3b82f6', ...over });

  it('tells Claude the declared text as `from`, and the computed value beside it', () => {
    const [t] = recordToken([], declared('#ff0000'), ctx());
    expect(t.edit.changes).toEqual([{ prop: '--brand', from: 'var(--blue-500)', to: '#ff0000' }]);
    expect(t.edit.token).toEqual({ name: '--brand', computed: '#3b82f6' });
    expect(t.values[changeKey('--brand', null)]).toEqual({ from: 'var(--blue-500)', to: '#ff0000' });
  });

  it('carries no computed value when it is the declared text', () => {
    const [t] = recordToken([], change('#ff0000', { computed: '#111111' }), ctx());
    expect(t.edit.token).toEqual({ name: '--brand' });
  });

  it('drops the edit when the value goes back to what was on screen, or to what was declared', () => {
    const first = recordToken([], declared('#ff0000'), ctx());
    expect(recordToken(first, declared('#3b82f6'), ctx())).toEqual([]);
    expect(recordToken(first, declared('var(--blue-500)'), ctx())).toEqual([]);
  });

  it('takes the same value in another notation as no change, against what was declared or computed', () => {
    expect(recordToken([], change('rgb(255, 0, 0)', { from: '#ff0000', computed: '#ff0000' }), ctx())).toEqual([]);
    expect(recordToken([], change('#FF0000', { from: 'rgb(255 0 0)' }), ctx())).toEqual([]);
    expect(recordToken([], declared('#3b82f6', { computed: 'rgb(59, 130, 246)' }), ctx())).toEqual([]);
    expect(recordToken([], change('16px', { from: '1rem' }), ctx())).toEqual([]);
    expect(recordToken([], change('#fe0000', { from: '#ff0000', computed: '#ff0000' }), ctx())).toHaveLength(1);
  });

  it('keeps the first declared text and computed value as the value moves on', () => {
    const first = recordToken([], declared('#ff0000'), ctx());
    const next = recordToken(first, declared('#00ff00', { from: '#ff0000', computed: '#ff0000' }), ctx());
    expect(next[0].edit.changes[0].from).toBe('var(--blue-500)');
    expect(next[0].edit.token?.computed).toBe('#3b82f6');
  });
});

describe('recordToken after the edit was verified', () => {
  it('starts from what the page declares now, not from what it declared before the last edit', () => {
    const first = recordToken([], change('#ff0000'), ctx());
    // Source holds #ff0000 now. A new edit goes from there, under the same id so the list shows one edit.
    const next = recordToken(first, change('#0000ff', { from: '#ff0000', restart: true }), ctx());
    expect(next).toHaveLength(1);
    expect(next[0].edit.id).toBe(first[0].edit.id);
    expect(next[0].edit.changes).toEqual([{ prop: '--brand', from: '#ff0000', to: '#0000ff' }]);
  });

  it('keeps an edit that goes back to the first value, since source holds the second', () => {
    const first = recordToken([], change('#ff0000'), ctx());
    const back = recordToken(first, change('#111111', { from: '#ff0000', restart: true }), ctx());
    expect(back).toHaveLength(1);
    expect(back[0].edit.changes[0]).toEqual({ prop: '--brand', from: '#ff0000', to: '#111111' });
  });

  it('drops the edit when the value goes back to what the page declares now', () => {
    const first = recordToken([], change('#ff0000'), ctx());
    expect(recordToken(first, change('#ff0000', { from: '#ff0000', restart: true }), ctx())).toEqual([]);
  });
});

describe('sameText', () => {
  it('ignores the spacing around and inside a value', () => {
    expect(sameText(' 4px  8px', '4px 8px ')).toBe(true);
    expect(sameText('4px', '5px')).toBe(false);
  });
});

describe('a token edit among versions of a page', () => {
  const list = recordToken([], change('#ff0000'), ctx());

  it('is never forked into a variant', () => {
    expect(forkEdits(list, '', '/', 'v1', () => 'x')).toEqual([]);
  });

  it('never holds back the other edits for a version to be chosen, nor is held back itself', () => {
    expect(undecided(list).size).toBe(0);
  });

  it('is left as it is when a version is chosen', () => {
    expect(chooseVersion(list, 'v1', '/')).toEqual(list);
  });
});
