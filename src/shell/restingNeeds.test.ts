import { describe, expect, it } from 'vitest';
import type { FrameModel } from './board.ts';
import { type Needs, needsPageBecause, screensNeedingPage } from './restingNeeds.ts';

const frame = (id: string, over: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path: '/',
  device: 'Laptop',
  x: 0,
  y: 0,
  ...over,
});

const edit = (page: string, group = ''): Needs['edits'][number] =>
  ({ group, edit: { element: { page } } }) as unknown as Needs['edits'][number];

function needs(frames: FrameModel[], over: Partial<Needs> = {}): Needs {
  return { frames, edits: [], working: {}, layered: {}, commentOn: null, ...over };
}

describe('why a screen needs its live page', () => {
  it('has no reason when nothing is going on', () => {
    const f = frame('a');
    expect(needsPageBecause(f, needs([f]))).toBeNull();
  });

  it('a screen named like something every object has is not one Claude is working in', () => {
    const f = frame('toString');
    expect(needsPageBecause(f, needs([f]))).toBeNull();
  });

  it('a draft, which has no snapshot to stand as', () => {
    const f = frame('a', { path: '/__canvas-draft/home' });
    expect(screensNeedingPage(needs([f])).has('a')).toBe(true);
  });

  it('a variant, an option, and what they were made from', () => {
    const src = frame('src');
    const variant = frame('v', { variant: { name: 'Variant A', of: 'src' } });
    const option = frame('o', { optionOf: 'other' });
    const other = frame('other');
    const alone = frame('alone');
    const n = needs([src, variant, option, other, alone]);
    expect([...screensNeedingPage(n)].sort()).toEqual(['o', 'other', 'src', 'v']);
  });

  it('an edit on its page, for the screens that show it', () => {
    const a = frame('a', { path: '/settings' });
    const b = frame('b', { path: '/other' });
    const n = needs([a, b], { edits: [edit('/settings')] });
    expect(needsPageBecause(a, n)).toMatch(/edit/);
    expect(needsPageBecause(b, n)).toBeNull();
  });

  it('a variant’s edit is for that variant, not the ordinary screens', () => {
    const a = frame('a', { path: '/settings' });
    const c = frame('c', { path: '/settings' });
    const v = frame('v', { path: '/settings', variant: { name: 'V', of: 'a' } });
    const n = needs([a, c, v], { edits: [edit('/settings', 'v')] });
    expect(needsPageBecause(v, n)).toBeTruthy();
    // c has the same page but isn't the variant; a is kept for being its source.
    expect(needsPageBecause(c, n)).toBeNull();
    expect(needsPageBecause(a, n)).toMatch(/compared/);
  });

  it('Claude working in it, whole or in an element', () => {
    const a = frame('a');
    const b = frame('b');
    const n = needs([a, b], { working: { a: null, b: 'el_1' } });
    expect(needsPageBecause(a, n)).toMatch(/Claude/);
    expect(needsPageBecause(b, n)).toMatch(/Claude/);
  });

  it('a dialog open in it, and a comment open on it', () => {
    const a = frame('a');
    const b = frame('b');
    const c = frame('c');
    const n = needs([a, b, c], { layered: { a: true, c: false }, commentOn: 'b' });
    expect(needsPageBecause(a, n)).toMatch(/dialog/);
    expect(needsPageBecause(b, n)).toMatch(/comment/);
    expect(needsPageBecause(c, n)).toBeNull();
  });
});
