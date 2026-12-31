// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { ctx, el, same } from '../model/editFixtures.ts';
import { recordChange, type TrackedEdit } from '../model/edits.ts';
import { recordToken, type TokenChange } from '../model/tokenEdits.ts';
import type { LiveToken } from '../shared/tokens.ts';
import { renderHook } from './testRender.ts';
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
      omitted: 0,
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
    const { change, hook } = await setup([{ name: '--brand', value: '#ff0000' }], edits, ['token:--brand']);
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

describe('useTokens.set with a reference', () => {
  const live: LiveToken[] = [
    { name: '--a', value: '#ff8800' },
    { name: '--b', value: '#ff8800', declared: 'var(--a)' },
    { name: '--c', value: '#ff8800', declared: 'var(--b)' },
    { name: '--d', value: '#123456' },
  ];

  it('takes a typed token name as a reference over the declaration, and says nothing', async () => {
    const { change, hook } = await setup(live);
    expect(hook.result.current.set('--b', '--d')).toBeNull();
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({ name: '--b', from: 'var(--a)', computed: '#ff8800', to: 'var(--d)' }),
    );
  });

  it('refuses a token that is not declared, and one that would go round, with the reason, recording nothing', async () => {
    const { change, hook } = await setup(live);
    expect(hook.result.current.set('--b', '--nope')).toBe('No token is called --nope.');
    expect(hook.result.current.set('--b', 'var(--c)')).toBe('--c follows --b, so that would go round in a circle.');
    expect(change).not.toHaveBeenCalled();
  });

  it('sees a cycle made through the board’s own edits', async () => {
    const edits = recordToken([], { name: '--d', from: '#123456', to: 'var(--a)' }, ctx());
    const { change, hook } = await setup(live, edits);
    expect(hook.result.current.set('--a', '--d')).toBe('--d follows --a, so that would go round in a circle.');
    expect(change).not.toHaveBeenCalled();
  });
});

describe('useTokens.set right after an edit verified', () => {
  /** The panel's reads: the first answers at once, later ones wait for `release`. */
  function lagging(
    edits = recordToken([], { name: '--brand', from: '#111111', to: '#ff0000' }, ctx()),
    first: LiveToken[] = [{ name: '--brand', value: '#111111', declared: '#111111' }],
  ) {
    let release: (tokens: LiveToken[]) => void = () => {};
    let reads = 0;
    const read = vi.fn(async (): Promise<LiveToken[] | null> => {
      reads += 1;
      if (reads === 1) return first;
      return new Promise((resolve) => {
        release = resolve;
      });
    });
    const change = vi.fn<(c: TokenChange) => void>();
    const state = { verified: new Set<string>(), stateKey: 'applied' };
    const hook = renderHook(() =>
      useTokens({
        frames: [frame],
        connected: { f1: true },
        edits,
        declaredIn: {},
        read,
        omitted: 0,
        change,
        discard: vi.fn(),
        verified: state.verified,
        stateKey: state.stateKey,
      }),
    );
    return { hook, state, change, release: (t: LiveToken[]) => release(t) };
  }

  it('starts from what the verified edit made the page declare, not from the read taken before it', async () => {
    const { hook, state, change } = lagging();
    await act(async () => {});
    // The edit is verified: the page declares #ff0000 now, but the panel's new read has not come back.
    state.verified = new Set(['token:--brand']);
    state.stateKey = 'verified';
    hook.rerender();
    await act(async () => {});
    hook.result.current.set('--brand', '#0000ff');
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({ from: '#ff0000', computed: '#ff0000', restart: true }),
    );
  });

  it('starts from the new read once it has come back', async () => {
    const { hook, state, change, release } = lagging();
    await act(async () => {});
    state.verified = new Set(['token:--brand']);
    state.stateKey = 'verified';
    hook.rerender();
    await act(async () => {});
    await act(async () => release([{ name: '--brand', value: '#ff0000', declared: 'red' }]));
    hook.result.current.set('--brand', '#0000ff');
    expect(change).toHaveBeenCalledWith(expect.objectContaining({ from: 'red', computed: '#ff0000', restart: true }));
  });

  it('starts from the text of a verified reference, and the value it computes to, not the read taken before it', async () => {
    const edits = recordToken([], { name: '--b', from: 'var(--a)', computed: '#ff8800', to: 'var(--d)' }, ctx());
    const first = [
      { name: '--a', value: '#ff8800' },
      { name: '--b', value: '#ff8800', declared: 'var(--a)' },
      { name: '--d', value: '#123456' },
    ];
    const { hook, state, change } = lagging(edits, first);
    await act(async () => {});
    state.verified = new Set(['token:--b']);
    state.stateKey = 'verified';
    hook.rerender();
    await act(async () => {});
    hook.result.current.set('--b', '#0000ff');
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({ from: 'var(--d)', computed: '#123456', to: '#0000ff', restart: true }),
    );
  });
});

describe('useTokens following the root', () => {
  it('asks the screens it reads to follow their root while the panel shows, and reads again when one changed', async () => {
    const followRoot = vi.fn<(id: string, on: boolean) => void>();
    const read = vi.fn(async () => [{ name: '--brand', value: '#111111' }]);
    const hook = renderHook(() =>
      useTokens({
        frames: [frame],
        connected: { f1: true },
        edits: [],
        declaredIn: {},
        read,
        omitted: 0,
        change: vi.fn(),
        discard: vi.fn(),
        verified: new Set(),
        stateKey: '',
        followRoot,
      }),
    );
    await act(async () => {});
    expect(read).toHaveBeenCalledTimes(1);
    // Nothing follows while no panel shows, so a change heard is no reason to read.
    hook.result.current.rootChanged();
    await act(async () => new Promise((r) => setTimeout(r, 10)));
    expect(read).toHaveBeenCalledTimes(1);
    expect(followRoot).not.toHaveBeenCalled();

    let stop = () => {};
    await act(async () => {
      stop = hook.result.current.follow();
    });
    expect(followRoot).toHaveBeenCalledExactlyOnceWith('f1', true);
    await act(async () => {
      hook.result.current.rootChanged();
      hook.result.current.rootChanged();
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(read).toHaveBeenCalledTimes(2);
    await act(async () => stop());
    expect(followRoot).toHaveBeenLastCalledWith('f1', false);
  });
});

describe('useTokens.add', () => {
  async function adding(
    o: {
      found?: { file: string; value: string; where?: string }[] | null;
      edits?: TrackedEdit[];
      deployed?: boolean;
    } = {},
  ) {
    const change = vi.fn<(c: TokenChange) => void>();
    const stylesheets = vi.fn(async () => (o.found === undefined ? [] : o.found));
    const hook = renderHook(() =>
      useTokens({
        frames: [frame],
        connected: { f1: true },
        edits: o.edits ?? [],
        declaredIn: { '--brand': ['tokens.css'] },
        read: async () => [{ name: '--brand', value: '#3b82f6' }],
        omitted: 0,
        change,
        discard: vi.fn(),
        verified: new Set<string>(),
        stateKey: '',
        tailwind: 4,
        stylesheets,
        deployed: o.deployed,
      }),
    );
    await act(async () => {});
    return { change, stylesheets, api: () => hook.result.current };
  }

  it('records the token with nothing before it, in the file the colours are in', async () => {
    const t = await adding();
    const then = vi.fn(() => expect(t.change).toHaveBeenCalledOnce());
    expect(await t.api().add('--color-clay', '#c96442', then)).toBeNull();
    expect(then).toHaveBeenCalledOnce();
    expect(t.stylesheets).toHaveBeenCalledWith('--color-clay');
    expect(t.change).toHaveBeenCalledExactlyOnceWith({
      name: '--color-clay',
      from: '',
      to: '#c96442',
      added: true,
      declaredIn: ['tokens.css'],
    });
  });

  it('refuses a name that is taken, on the page or by now in a stylesheet, and records nothing', async () => {
    const t = await adding({ found: [{ file: 'a.css', value: 'red' }] });
    expect(await t.api().add('--brand', '#c96442')).toBe('There is already a token called --brand.');
    expect(await t.api().add('--color-clay', '#c96442')).toBe('There is already a token called --color-clay.');
    expect(await t.api().add('--color-red-500', '#c96442')).toBe('Tailwind already has --color-red-500.');
    expect(t.change).not.toHaveBeenCalled();
  });

  it('refuses a name a stylesheet declares off the root, saying where', async () => {
    const t = await adding({ found: [{ file: 'src/app.css', value: 'red', where: '.dark' }] });
    expect(await t.api().add('--color-clay', '#c96442')).toBe(
      '--color-clay is already declared in .dark (src/app.css).',
    );
    expect(t.change).not.toHaveBeenCalled();
  });

  it('doesn’t ask this project’s stylesheets about a deployed site', async () => {
    const t = await adding({ deployed: true, found: [{ file: 'a.css', value: 'red' }] });
    expect(await t.api().add('--color-clay', '#c96442')).toBeNull();
    expect(t.stylesheets).not.toHaveBeenCalled();
  });

  it('records nothing that is no longer wanted by the time the stylesheets answer', async () => {
    const t = await adding();
    const then = vi.fn();
    expect(await t.api().add('--color-clay', '#c96442', then, () => false)).toBeNull();
    expect(then).not.toHaveBeenCalled();
    expect(t.change).not.toHaveBeenCalled();
  });

  it('adds where the stylesheets can’t be asked', async () => {
    const t = await adding({ found: null });
    expect(await t.api().add('--color-clay', '#c96442')).toBeNull();
    expect(t.change).toHaveBeenCalledOnce();
  });

  it('counts the changes that use a new token, until it is verified', async () => {
    const made = recordToken([], { name: '--clay', from: '', to: '#c96442', added: true }, ctx());
    const used = recordChange(
      made,
      el('a'),
      'color',
      same('#000', 'var(--clay)'),
      { from: '#000', to: 'var(--clay)', token: '--clay' },
      ctx(),
    );
    const t = await adding({ edits: used });
    expect(t.api().rows.find((r) => r.name === '--clay')).toMatchObject({ added: true, uses: 1 });
    expect(t.api().taken.has('--clay')).toBe(true);
  });
});

describe('useTokens.set across triplets and colours', () => {
  const live: LiveToken[] = [
    { name: '--t', value: '222 47% 11%', triplet: 'hsl' },
    { name: '--u', value: '222 47% 11%', declared: 'var(--t)' },
    { name: '--s', value: '0 0% 0%', triplet: 'hsl' },
    { name: '--ok', value: '#ffffff' },
    { name: '--ink', value: '#000000' },
  ];

  it.each([
    ['--ok', '--t', '--t holds numbers, not a colour.'],
    ['--ok', 'var(--u)', '--u holds numbers, not a colour.'],
    ['--t', '--ok', '--ok is a whole colour, and --t holds numbers.'],
    ['--u', 'var(--ink)', '--ink is a whole colour, and --u holds numbers.'],
  ])('refuses to point %s at %s', async (name, typed, why) => {
    const { change, hook } = await setup(live);
    let said: string | null = null;
    act(() => {
      said = hook.result.current.set(name, typed);
    });
    expect(said).toBe(why);
    expect(change).not.toHaveBeenCalled();
  });

  it.each([
    ['--t', '--s'],
    ['--ok', '--ink'],
  ])('points %s at %s, of its own kind', async (name, typed) => {
    const { change, hook } = await setup(live);
    act(() => {
      hook.result.current.set(name, typed);
    });
    expect(change).toHaveBeenCalledWith(expect.objectContaining({ name, to: `var(${typed})` }));
  });
});
