// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { ctx } from '../model/editFixtures.ts';
import { EDITS_VERSION, parseSavedEdits } from '../model/savedEditsParse.ts';
import {
  recordToken,
  type TokenChange,
  tokenEdit,
  tokenEdits,
  tokenScopeOf,
  tokenValueOf,
} from '../model/tokenEdits.ts';
import { tokenDifferences, tokenWant } from '../model/tokenVerify.ts';
import { isThemeSelector, type LiveToken, tokenElementId } from '../shared/tokens.ts';
import { renderHook } from './testRender.ts';
import { scopeNote, tokenRows } from './tokenRows.ts';
import { useTokens } from './useTokens.ts';

/** The base declaration's edit and the theme's, made in one context so each has an id of its own. */
const both = () => {
  const c = ctx();
  return recordToken(recordToken([], base, c), dark, c);
};
const base = { name: '--brand', from: '#1f6feb', to: '#00ff00' };
const dark = { name: '--brand', selector: '.dark', from: '#58a6ff', to: '#ff0000' };

describe('tokenElementId', () => {
  it('is the token’s name for its base declaration, and the name with the theme for another', () => {
    expect(tokenElementId('--brand')).toBe('token:--brand');
    expect(tokenElementId('--brand', '.dark')).toBe('token:--brand@.dark');
    expect(tokenElementId('--brand', undefined)).toBe('token:--brand');
  });
});

describe('isThemeSelector', () => {
  it('takes a selector that stays one in a file and a message, and nothing that could end or open a rule', () => {
    for (const ok of ['.dark', ':root.dark', '[data-theme="dark"]', 'html[data-theme=dark]', '.a, .b'])
      expect(isThemeSelector(ok), ok).toBe(true);
    for (const bad of ['', ' ', '.a { x: y }', '.a;', '/* x */', 'a\\b', '<x>', 'a\nb', 'a'.repeat(121), 3, null])
      expect(isThemeSelector(bad), String(bad)).toBe(false);
  });
});

describe('two edits of one token in two themes', () => {
  it('are two edits: one for the base declaration, one for the theme’s, each with its own id and from', () => {
    const list = both();
    expect(list).toHaveLength(2);
    expect(list.map((t) => t.elementId)).toEqual(['token:--brand', 'token:--brand@.dark']);
    expect(new Set(list.map((t) => t.edit.id)).size).toBe(2);
    expect(list[1].edit.token).toEqual({ name: '--brand', selector: '.dark' });
    expect(list[1].edit.changes).toEqual([{ prop: '--brand', from: '#58a6ff', to: '#ff0000' }]);
    expect(list[0].edit.token?.selector).toBeUndefined();
    expect(tokenEdits(list)).toHaveLength(2);
  });

  it('are found each by its own scope, and the scope is read off the edit', () => {
    const list = both();
    expect(tokenValueOf(tokenEdit(list, '--brand') ?? list[0])).toBe('#00ff00');
    expect(tokenValueOf(tokenEdit(list, '--brand', '.dark') ?? list[0])).toBe('#ff0000');
    expect(tokenEdit(list, '--brand', '.light')).toBeUndefined();
    expect(list.map(tokenScopeOf)).toEqual([undefined, '.dark']);
  });

  it('move on and drop each on its own', () => {
    const list = both();
    const moved = recordToken(list, { ...dark, from: '#ff0000', to: '#0000ff' }, ctx());
    expect(moved.map((t) => tokenValueOf(t))).toEqual(['#00ff00', '#0000ff']);
    expect(moved[1].edit.id).toBe(list[1].edit.id);
    expect(moved[1].edit.changes[0].from).toBe('#58a6ff');
    const back = recordToken(moved, { ...dark, to: '#58a6ff' }, ctx());
    expect(back.map(tokenScopeOf)).toEqual([undefined]);
  });

  it('restart on their own after one was verified', () => {
    const list = both();
    const next = recordToken(list, { ...dark, from: '#ff0000', to: '#0000ff', restart: true }, ctx());
    expect(next[1].edit.changes[0]).toEqual({ prop: '--brand', from: '#ff0000', to: '#0000ff' });
    expect(next[0].edit.changes[0].from).toBe('#1f6feb');
  });
});

describe('a theme’s edit in the project’s saved edits', () => {
  const list = both();
  const saved = () => JSON.parse(JSON.stringify({ version: EDITS_VERSION, edits: list }));

  it('survives the file, and an edit saved without a selector is the base declaration', () => {
    expect(parseSavedEdits(saved())).toEqual(list);
    const json = saved();
    json.edits[0].edit.token = { name: '--brand' };
    expect(parseSavedEdits(json)[0].elementId).toBe('token:--brand');
  });

  it('is dropped when it is listed under the wrong id, or its selector can’t be one', () => {
    const wrongId = saved();
    wrongId.edits[1].elementId = 'token:--brand';
    expect(parseSavedEdits(wrongId).map((t) => t.elementId)).toEqual(['token:--brand']);
    const bad = saved();
    bad.edits[1].edit.token.selector = '.a { x: y }';
    expect(parseSavedEdits(bad).map((t) => t.elementId)).toEqual(['token:--brand']);
  });
});

describe('tokenRows with a theme showing', () => {
  const live: LiveToken[] = [
    {
      name: '--brand',
      value: '#58a6ff',
      declared: '#1f6feb',
      themes: [{ selector: '.dark', declared: '#58a6ff', applies: true }],
    },
    {
      name: '--accent',
      value: '#111111',
      themes: [{ selector: '.dark', declared: '#eeeeee', applies: false }],
    },
    { name: '--gap', value: '4px' },
  ];
  const find = (rows: ReturnType<typeof tokenRows>, name: string) => rows.find((r) => r.name === name);

  it('names the theme whose value it shows, and which others set the token again', () => {
    const rows = tokenRows(live, []);
    expect(find(rows, '--brand')).toMatchObject({ scope: '.dark', value: '#58a6ff', edited: false });
    expect(find(rows, '--accent')).toMatchObject({ alsoIn: ['.dark'], value: '#111111' });
    expect(find(rows, '--accent') && 'scope' in (find(rows, '--accent') ?? {})).toBe(false);
    const gap = find(rows, '--gap');
    expect(gap && 'scope' in gap).toBe(false);
    expect(gap && 'alsoIn' in gap).toBe(false);
  });

  it('shows the theme’s edit and not the base one while the theme applies, and the reverse when it doesn’t', () => {
    const edits = both();
    const themed = find(tokenRows(live, edits), '--brand');
    expect(themed).toMatchObject({ scope: '.dark', value: '#ff0000', original: '#58a6ff', edited: true });
    const light: LiveToken[] = [
      { name: '--brand', value: '#1f6feb', themes: [{ selector: '.dark', declared: '#58a6ff', applies: false }] },
    ];
    const plain = find(tokenRows(light, edits), '--brand');
    expect(plain).toMatchObject({ value: '#00ff00', original: '#1f6feb', edited: true, alsoIn: ['.dark'] });
    expect(plain && 'scope' in plain).toBe(false);
  });

  it('shows a base edit as no edit of the theme’s value', () => {
    const edits = recordToken([], base, ctx());
    expect(find(tokenRows(live, edits), '--brand')).toMatchObject({ scope: '.dark', value: '#58a6ff', edited: false });
  });

  it('lists the last theme that applies when several do', () => {
    const two: LiveToken[] = [
      {
        name: '--brand',
        value: 'blue',
        themes: [
          { selector: '.a', declared: 'red', applies: true },
          { selector: '.b', declared: 'blue', applies: true },
        ],
      },
    ];
    expect(find(tokenRows(two, []), '--brand')).toMatchObject({ scope: '.b' });
  });
});

describe('scopeNote', () => {
  it('names the theme in force, or the themes that set the token too, and nothing for a token no theme sets', () => {
    expect(scopeNote({ scope: '.dark' })?.text).toBe('In .dark');
    expect(scopeNote({ alsoIn: ['.dark', '.sepia'] })?.text).toBe('Also set in .dark, .sepia');
    expect(scopeNote({ scope: '.dark', alsoIn: ['.sepia'] })?.text).toBe('In .dark');
    expect(scopeNote({})).toBeNull();
    expect(scopeNote({ alsoIn: [] })).toBeNull();
  });
});

describe('verifying a theme’s edit', () => {
  it('asks for the selector with the value it wants', () => {
    const [t] = recordToken([], dark, ctx());
    expect(tokenWant(t)).toEqual({ name: '--brand', want: '#ff0000', selector: '.dark' });
    const [b] = recordToken([], base, ctx());
    expect(tokenWant(b)).toEqual({ name: '--brand', want: '#00ff00' });
  });

  const read = (declared: string, applies = false): LiveToken[] => [
    { name: '--brand', value: '#1f6feb', themes: [{ selector: '.dark', declared, applies }] },
  ];

  it('reads the theme’s declaration, whatever theme the screen shows', () => {
    expect(tokenDifferences('--brand', '#ff0000', read('#ff0000'), '.dark')).toEqual([]);
    expect(tokenDifferences('--brand', '#ff0000', read('rgb(255, 0, 0)'), '.dark')).toEqual([]);
    expect(tokenDifferences('--brand', '#ff0000', read('#58a6ff'), '.dark')).toEqual([
      '--brand in .dark: wanted #ff0000, declared as #58a6ff',
    ]);
  });

  it('says so when the screen’s page has no declaration under that selector', () => {
    expect(tokenDifferences('--brand', '#ff0000', [{ name: '--brand', value: '#1f6feb' }], '.dark')).toEqual([
      '--brand in .dark: not declared there',
    ]);
  });

  it('checks a reference against the theme’s declaration, and the value too while the theme shows', () => {
    const page: LiveToken[] = [
      { name: '--ink', value: '#111111' },
      { name: '--brand', value: '#111111', themes: [{ selector: '.dark', declared: 'var(--ink)', applies: true }] },
    ];
    expect(tokenDifferences('--brand', 'var(--ink)', page, '.dark')).toEqual([]);
    expect(tokenDifferences('--brand', 'var(--ink)', read('#111111'), '.dark')).toEqual([
      '--brand in .dark: wanted var(--ink), declared as #111111',
    ]);
  });

  it('leaves the base declaration to be read as it was, whatever themes the token has', () => {
    const page: LiveToken[] = [
      {
        name: '--brand',
        value: '#00ff00',
        declared: '#00ff00',
        themes: [{ selector: '.dark', declared: '#abc', applies: false }],
      },
    ];
    expect(tokenDifferences('--brand', '#00ff00', page)).toEqual([]);
  });
});

describe('useTokens with a theme showing', () => {
  const frame = { id: 'f1', path: '/', device: 'Laptop', x: 0, y: 0 } as FrameModel;
  const live: LiveToken[] = [
    {
      name: '--brand',
      value: '#58a6ff',
      declared: '#1f6feb',
      themes: [{ selector: '.dark', declared: '#58a6ff', applies: true }],
    },
  ];

  async function setup(edits = recordToken([], base, ctx()), verified: string[] = []) {
    const change = vi.fn<(c: TokenChange) => void>();
    const discard = vi.fn();
    const hook = renderHook(() =>
      useTokens({
        frames: [frame],
        connected: { f1: true },
        edits,
        declaredIn: { '--brand': ['tokens.css'] },
        read: async () => live,
        omitted: 0,
        change,
        discard,
        verified: new Set(verified),
        stateKey: '',
      }),
    );
    await act(async () => {});
    return { change, discard, hook };
  }

  it('edits the theme’s declaration: its selector, its text as `from`, no base text', async () => {
    const { change, hook } = await setup();
    hook.result.current.set('--brand', '#ff0000');
    expect(change).toHaveBeenCalledExactlyOnceWith({
      name: '--brand',
      selector: '.dark',
      from: '#58a6ff',
      computed: '#58a6ff',
      to: '#ff0000',
      declaredIn: ['tokens.css'],
      restart: false,
    });
  });

  it('resets the theme’s edit and not the base one', async () => {
    const { discard, hook } = await setup();
    hook.result.current.reset('--brand');
    expect(discard).toHaveBeenCalledWith('token:--brand@.dark');
  });

  it('starts over from the theme’s own verified edit, and from none that is another theme’s', async () => {
    const edits = both();
    const { change, hook } = await setup(edits, ['token:--brand@.dark']);
    hook.result.current.set('--brand', '#0000ff');
    expect(change).toHaveBeenCalledWith(expect.objectContaining({ selector: '.dark', restart: true }));
    const other = await setup(edits, ['token:--brand']);
    other.hook.result.current.set('--brand', '#0000ff');
    expect(other.change).toHaveBeenCalledWith(expect.objectContaining({ selector: '.dark', restart: false }));
  });
});
