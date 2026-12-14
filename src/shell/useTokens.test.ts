// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { LiveToken } from '../shared/tokens.ts';
import type { FrameModel } from './board.ts';
import { ctx } from './editFixtures.ts';
import type { TrackedEdit } from './edits.ts';
import { renderHook } from './testRender.ts';
import { recordToken, type TokenChange } from './tokenEdits.ts';
import { useTokens } from './useTokens.ts';

const frame = { id: 'f1', path: '/', device: 'Laptop', x: 0, y: 0 } as FrameModel;

async function setup(live: LiveToken[], edits: TrackedEdit[] = [], verified: string[] = []) {
  const change = vi.fn<(c: TokenChange) => void>();
  const hook = renderHook(() =>
    useTokens({
      frames: [frame],
      connected: { f1: true },
      edits,
      declaredIn: { '--brand': ['tokens.css'] },
      read: async () => live,
      change,
      discard: vi.fn(),
      verified: new Set(verified),
      stateKey: '',
    }),
  );
  await act(async () => {});
  return { change, hook };
}

describe('useTokens.set', () => {
  it('tells the edit what the declaration says and what the page computed, and where it is declared', async () => {
    const { change, hook } = await setup([{ name: '--brand', value: '#3b82f6', declared: 'var(--blue-500)' }]);
    hook.result.current.set('--brand', '#ff0000');
    expect(change).toHaveBeenCalledExactlyOnceWith({
      name: '--brand',
      from: 'var(--blue-500)',
      computed: '#3b82f6',
      to: '#ff0000',
      declaredIn: ['tokens.css'],
      restart: false,
    });
  });

  it('uses the computed value for both where the declaration could not be read', async () => {
    const { change, hook } = await setup([{ name: '--brand', value: '#3b82f6' }]);
    hook.result.current.set('--brand', '#ff0000');
    expect(change).toHaveBeenCalledWith(expect.objectContaining({ from: '#3b82f6', computed: '#3b82f6' }));
  });

  it('starts over from the page when the token’s last edit was verified', async () => {
    const edits = recordToken([], { name: '--brand', from: '#111111', to: '#ff0000' }, ctx());
    const { change, hook } = await setup([{ name: '--brand', value: '#ff0000' }], edits, ['--brand']);
    hook.result.current.set('--brand', '#0000ff');
    expect(change).toHaveBeenCalledWith(expect.objectContaining({ from: '#ff0000', restart: true }));
  });

  it('records nothing for a value that could not stay one declaration', async () => {
    const { change, hook } = await setup([{ name: '--brand', value: '#3b82f6' }]);
    for (const bad of ['calc(1px', 'rgb(1,2,3', 'red; x: y', '', 'url(x)']) hook.result.current.set('--brand', bad);
    expect(change).not.toHaveBeenCalled();
  });

  it('does nothing for a token the page does not list', async () => {
    const { change, hook } = await setup([]);
    hook.result.current.set('--nope', '1px');
    expect(change).not.toHaveBeenCalled();
  });
});
