// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { ctx } from '../model/editFixtures.ts';
import { recordToken, type TokenChange } from '../model/tokenEdits.ts';
import type { LiveToken } from '../shared/tokens.ts';
import { renderHook } from './testRender.ts';
import { tokenRows, widthsNote } from './tokenRows.ts';
import { useTokens } from './useTokens.ts';

const live: LiveToken[] = [
  { name: '--gap', value: '4px', media: ['(min-width: 5000px)', 'print'] },
  { name: '--ink', value: '#111111' },
];

describe('a token declared again for some widths', () => {
  it('is carried on the row, and not on a token no query declares again', () => {
    const [gap, ink] = tokenRows(live, []);
    expect(gap.media).toEqual(['(min-width: 5000px)', 'print']);
    expect('media' in ink).toBe(false);
  });

  it('says what it is declared as at each condition, that there is another value where that isn’t known, and else nothing', () => {
    const [gap] = tokenRows([{ ...live[0], mediaValues: [{ media: 'print', declared: 'var(--ink)' }] }], []);
    const note = widthsNote(gap);
    expect(note?.lines).toEqual([
      { media: '(min-width: 5000px)', text: 'At (min-width: 5000px): another value' },
      { media: 'print', text: 'At print: var(--ink)' },
    ]);
    expect(note?.title).toContain('the base declaration only');
    expect(widthsNote({})).toBeNull();
    expect(widthsNote({ media: [] })).toBeNull();
  });

  it('is kept on the edit for Claude, from the first change on, and not asked of the edit when there is none', () => {
    const media = ['(min-width: 5000px)'];
    const [t] = recordToken([], { name: '--gap', from: '4px', to: '8px', media }, ctx());
    expect(t.edit.token).toEqual({ name: '--gap', media });
    const next = recordToken([t], { name: '--gap', from: '8px', to: '9px' }, ctx());
    expect(next[0].edit.token?.media).toEqual(media);
    const [plain] = recordToken([], { name: '--ink', from: '#111111', to: '#222222' }, ctx());
    expect(plain.edit.token && 'media' in plain.edit.token).toBe(false);
  });
});

describe('useTokens.set for a token declared again for some widths', () => {
  const frame = { id: 'f1', path: '/', device: 'Laptop', x: 0, y: 0 } as FrameModel;

  it('passes the conditions to the edit', async () => {
    const change = vi.fn<(c: TokenChange) => void>();
    const hook = renderHook(() =>
      useTokens({
        frames: [frame],
        connected: { f1: true },
        edits: [],
        declaredIn: {},
        read: async () => live,
        omitted: 0,
        change,
        discard: vi.fn(),
        verified: new Set(),
        stateKey: '',
      }),
    );
    await act(async () => {});
    hook.result.current.set('--gap', '8px');
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({ name: '--gap', media: ['(min-width: 5000px)', 'print'] }),
    );
    hook.result.current.set('--ink', '#222222');
    expect(change).toHaveBeenLastCalledWith(expect.not.objectContaining({ media: expect.anything() }));
  });
});
