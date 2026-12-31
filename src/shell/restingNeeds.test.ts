import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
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

  it('a change to a component, for the screens that have one or haven’t said', () => {
    const t = {
      group: '',
      elementId: 'e1',
      edit: {
        element: { page: '/', source: 'src/B.tsx:5:5' },
        componentReach: { name: 'B', file: 'src/B.tsx', line: 3, reach: 'every' },
      },
    } as unknown as Needs['edits'][number];
    const frames = [frame('own'), frame('has', { path: '/b' }), frame('none', { path: '/c' })];
    const hasNone = (_: unknown, f: FrameModel) => f.id !== 'has';
    // The page it was made on always shows it.
    expect([...screensNeedingPage(needs(frames, { edits: [t], hasNone }))]).toEqual(['own', 'has']);
    expect(screensNeedingPage(needs(frames, { edits: [t] })).size).toBe(3);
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

  describe('a verified edit', () => {
    const verifiedAt = (at: number | null) => () => at;
    const settings = frame('a', { path: '/settings' });

    it('stops needing the page once the screen took a snapshot after it was verified', () => {
      const n = needs([settings], { edits: [edit('/settings')], verifiedAt: verifiedAt(100), snapshotAt: () => 150 });
      expect(needsPageBecause(settings, n)).toBeNull();
    });

    it('still needs it with no snapshot, or one taken before', () => {
      const e = [edit('/settings')];
      const none = needs([settings], { edits: e, verifiedAt: verifiedAt(100), snapshotAt: () => null });
      const before = needs([settings], { edits: e, verifiedAt: verifiedAt(100), snapshotAt: () => 99 });
      expect(needsPageBecause(settings, none)).toMatch(/edit/);
      expect(needsPageBecause(settings, before)).toMatch(/edit/);
    });

    it('an edit not verified (not sent, sent, applied, failed, or changed since) still needs it', () => {
      const n = needs([settings], { edits: [edit('/settings')], verifiedAt: verifiedAt(null), snapshotAt: () => 500 });
      expect(needsPageBecause(settings, n)).toMatch(/edit/);
    });

    it('a variant stays live whatever its edits', () => {
      const v = frame('v', { path: '/settings', variant: { name: 'V', of: 'a' } });
      const n = needs([settings, v], {
        edits: [edit('/settings', 'v')],
        verifiedAt: verifiedAt(1),
        snapshotAt: () => 9,
      });
      expect(needsPageBecause(v, n)).toMatch(/compared/);
    });

    it('a token edit, for the whole board, lets every screen rest once verified and live again when changed', () => {
      const token = { group: '', edit: { token: { name: '--brand' } } } as unknown as Needs['edits'][number];
      const other = frame('b', { path: '/other' });
      const done = needs([settings, other], { edits: [token], verifiedAt: verifiedAt(10), snapshotAt: () => 20 });
      expect(screensNeedingPage(done).size).toBe(0);
      const changed = needs([settings, other], { edits: [token], verifiedAt: verifiedAt(null), snapshotAt: () => 20 });
      expect(screensNeedingPage(changed).size).toBe(2);
    });
  });
});
