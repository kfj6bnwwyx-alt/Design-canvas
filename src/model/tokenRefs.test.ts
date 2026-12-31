import { describe, expect, it } from 'vitest';
import { ctx } from './editFixtures.ts';
import { recordToken } from './tokenEdits.ts';
import { pointsAt, referenceProblem, resolvedValue, tokenTexts, typedReference, typedValue } from './tokenRefs.ts';

const live = [
  { name: '--a', value: '#ff8800' },
  { name: '--b', value: '#ff8800', declared: 'var(--a)' },
  { name: '--c', value: '#ff8800', declared: 'var(--b)' },
  { name: '--d', value: '#123456' },
  { name: '--e', value: '8px', declared: 'calc(var(--a) * 2)' },
];

describe('pointsAt', () => {
  it('names the token a declaration is when the whole of it is one var()', () => {
    expect(pointsAt('var(--a)')).toBe('--a');
    expect(pointsAt(' var(--a, 4px) ')).toBe('--a');
    for (const text of ['#fff', 'calc(var(--a) * 2)', 'var(--a) var(--b)', 'var(--tw-ring)', '', undefined]) {
      expect(pointsAt(text), String(text)).toBeNull();
    }
  });
});

describe('typedReference', () => {
  it('takes a token’s name or a var() of it, and nothing else', () => {
    expect(typedReference('--d')).toBe('var(--d)');
    expect(typedReference(' var(--d) ')).toBe('var(--d)');
    for (const text of ['#fff', 'd', 'var(--d, 1px)', 'var(--d) 1px', '--tw-x'])
      expect(typedReference(text), text).toBeNull();
  });
});

describe('referenceProblem', () => {
  const texts = tokenTexts(live, []);

  it('lets a token point at a declared one that doesn’t lead back to it', () => {
    expect(referenceProblem('--b', '--d', texts)).toBeNull();
    expect(referenceProblem('--d', '--c', texts)).toBeNull();
  });

  it('refuses a token that isn’t declared, and one pointing at itself', () => {
    expect(referenceProblem('--b', '--nope', texts)).toBe('No token is called --nope.');
    expect(referenceProblem('--b', '--b', texts)).toBe('A token can’t point at itself.');
  });

  it('refuses a cycle, through one token or several, naming the way round', () => {
    expect(referenceProblem('--b', '--c', texts)).toBe('--c follows --b, so that would go round in a circle.');
    expect(referenceProblem('--a', '--c', texts)).toBe(
      '--c follows --a through --b, so that would go round in a circle.',
    );
  });

  it('follows an edit’s reference too, and ignores a chain that already loops without it', () => {
    const edits = recordToken([], { name: '--d', from: '#123456', to: 'var(--a)' }, ctx());
    const withEdit = tokenTexts(live, edits);
    expect(referenceProblem('--a', '--d', withEdit)).toBe('--d follows --a, so that would go round in a circle.');
    const loop = new Map([
      ['--x', 'var(--y)'],
      ['--y', 'var(--x)'],
      ['--z', '#fff'],
    ]);
    expect(referenceProblem('--z', '--x', loop)).toBeNull();
  });
});

describe('resolvedValue', () => {
  const texts = tokenTexts(live, []);
  const values = new Map(live.map((t) => [t.name, t.value]));

  it('goes through each token it points at to the one with a value of its own', () => {
    expect(resolvedValue('--c', texts, values)).toBe('#ff8800');
    const moved = new Map(values).set('--a', '#00ff00');
    expect(resolvedValue('--c', texts, moved)).toBe('#00ff00');
  });

  it('is the token’s own value when it points at nothing the board knows, or goes round', () => {
    expect(resolvedValue('--d', texts, values)).toBe('#123456');
    expect(resolvedValue('--e', texts, values)).toBe('8px');
    const gone = new Map([['--q', 'var(--missing)']]);
    expect(resolvedValue('--q', gone, new Map([['--q', '1px']]))).toBe('1px');
    const loop = new Map([
      ['--x', 'var(--y)'],
      ['--y', 'var(--x)'],
    ]);
    expect(
      resolvedValue(
        '--x',
        loop,
        new Map([
          ['--x', '1px'],
          ['--y', '2px'],
        ]),
      ),
    ).toBe('2px');
  });
});

describe('typedValue', () => {
  const texts = tokenTexts(live, []);

  it('writes a typed name or var() as the reference, and leaves any other text as typed', () => {
    expect(typedValue('--b', '--d', texts)).toEqual({ to: 'var(--d)' });
    expect(typedValue('--b', 'var(--d)', texts)).toEqual({ to: 'var(--d)' });
    expect(typedValue('--b', '#ff0000', texts)).toEqual({ to: '#ff0000' });
    expect(typedValue('--b', 'var(--d, 1px)', texts)).toEqual({ to: 'var(--d, 1px)' });
  });

  it('gives the reason for a reference that can’t be made', () => {
    expect(typedValue('--b', '--nope', texts)).toEqual({ problem: 'No token is called --nope.' });
    expect(typedValue('--b', 'var(--c)', texts)).toEqual({
      problem: '--c follows --b, so that would go round in a circle.',
    });
  });
});
