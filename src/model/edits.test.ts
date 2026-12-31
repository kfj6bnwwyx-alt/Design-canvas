import { describe, expect, it } from 'vitest';
import { isTokenEdit } from '../shared/edit.ts';
import { ctx, el, same } from './editFixtures.ts';
import { toPayload } from './editSending.ts';
import {
  changeKey,
  findEdit,
  originalToken,
  originalValue,
  recordChange,
  type Scope,
  type TrackedEdit,
} from './edits.ts';

describe('recordChange', () => {
  it('creates one edit per element in the SPEC payload shape', () => {
    const c = ctx();
    let edits: TrackedEdit[] = [];
    edits = recordChange(edits, el('a'), 'font-size', same('14px', '16px'), same('14px', '16px'), c);
    edits = recordChange(edits, el('a'), 'padding-top', same('12px', '16px'), same('12px', '16px'), c);
    edits = recordChange(edits, el('b'), 'gap', same('12px', '8px'), same('12px', '8px'), c);
    expect(toPayload(edits)).toEqual([
      {
        id: 'e_tst0_01',
        framework: 'unknown',
        css: 'none',
        element: {
          source: null,
          page: '/',
          selector: '.card > .header',
          classes: 'header',
          text: 'Recent orders',
          html: '<div class="header">Recent orders</div>',
        },
        changes: [
          { prop: 'font-size', from: '14px', to: '16px' },
          { prop: 'padding-top', from: '12px', to: '16px' },
        ],
        status: 'pending',
      },
      expect.objectContaining({ id: 'e_tst0_02', changes: [{ prop: 'gap', from: '12px', to: '8px' }] }),
    ]);
  });

  it('links an edit to the thread it answers, and keeps the link on later changes', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'gap', same('12px', '16px'), same('12px', '16px'), c, null, 'f', '', 't1');
    expect(edits[0].edit.thread).toBe('t1');
    edits = recordChange(edits, el('a'), 'font-size', same('14px', '16px'), same('14px', '16px'), c);
    expect(edits[0].edit.thread).toBe('t1');
    const plain = recordChange([], el('b'), 'gap', same('12px', '16px'), same('12px', '16px'), c);
    expect(plain[0].edit).not.toHaveProperty('thread');
  });

  it('carries how many elements are like it once that has been counted, and keeps it when it no longer is', () => {
    const counted = { ...ctx(), similarOf: () => ({ count: 5, screens: 2 }) };
    const plain = recordChange([], el('a'), 'gap', same('12px', '16px'), same('12px', '16px'), ctx());
    expect(plain[0].edit).not.toHaveProperty('similar');
    let edits = recordChange(plain, el('a'), 'font-size', same('14px', '16px'), same('14px', '16px'), counted);
    expect(edits[0].edit.similar).toEqual({ count: 5, screens: 2 });
    edits = recordChange(edits, el('a'), 'gap', same('16px', '20px'), same('16px', '20px'), ctx());
    expect(edits[0].edit.similar).toEqual({ count: 5, screens: 2 });
  });

  it('keeps the first from when a prop changes again', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'font-size', same('14px', '16px'), same('14px', '16px'), c);
    edits = recordChange(edits, el('a'), 'font-size', same('16px', '18px'), same('16px', '18px'), c);
    expect(edits[0].edit.changes).toEqual([{ prop: 'font-size', from: '14px', to: '18px' }]);
  });

  it('drops a change that returns to the original, and an edit left empty', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'font-size', same('14px', '16px'), same('14px', '16px'), c);
    edits = recordChange(edits, el('a'), 'margin-top', same('0px', '4px'), same('0px', '4px'), c);
    edits = recordChange(edits, el('a'), 'font-size', same('16px', '14px'), same('16px', '14px'), c);
    expect(edits[0].edit.changes).toEqual([{ prop: 'margin-top', from: '0px', to: '4px' }]);
    edits = recordChange(edits, el('a'), 'margin-top', same('4px', '0px'), same('4px', '0px'), c);
    expect(edits).toEqual([]);
  });

  it('ignores a no-op change on an untouched element', () => {
    expect(recordChange([], el('a'), 'font-size', same('14px', '14px'), same('14px', '14px'), ctx())).toEqual([]);
  });

  it('keeps breakpoint changes apart from all-widths ones', () => {
    const c = ctx();
    const tablet = { breakpoint: 'Tablet', media: '(min-width: 768px) and (max-width: 1279px)' };
    let edits = recordChange([], el('a'), 'padding-top', same('12px', '16px'), same('12px', '16px'), c);
    edits = recordChange(edits, el('a'), 'padding-top', same('16px', '24px'), same('16px', '24px'), c, tablet);
    expect(edits[0].edit.changes).toEqual([
      { prop: 'padding-top', from: '12px', to: '16px' },
      { prop: 'padding-top', from: '16px', to: '24px', ...tablet },
    ]);
    expect(originalValue(edits, el('a'), 'padding-top', tablet)).toBe('16px');
    expect(originalValue(edits, el('a'), 'padding-top', null)).toBe('12px');
    edits = recordChange(edits, el('a'), 'padding-top', same('24px', '16px'), same('24px', '16px'), c, tablet);
    expect(edits[0].edit.changes).toEqual([{ prop: 'padding-top', from: '12px', to: '16px' }]);
  });

  it('keeps payload classes and raw CSS apart', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'padding-top', same('12px', '16px'), same('pt-3', 'pt-4'), c);
    edits = recordChange(edits, el('a'), 'padding-top', same('16px', '20px'), same('pt-4', 'pt-5'), c);
    expect(edits[0].edit.changes).toEqual([{ prop: 'padding-top', from: 'pt-3', to: 'pt-5' }]);
    expect(edits[0].values).toEqual({ 'padding-top|': { from: '12px', to: '20px' } });
    expect(originalValue(edits, el('a'), 'padding-top', null)).toBe('12px');
    // Back to 12px by hand: the change goes, whatever the classes say.
    edits = recordChange(edits, el('a'), 'padding-top', same('20px', '12px'), same('pt-5', 'pt-3'), c);
    expect(edits).toEqual([]);
  });

  it('flags a change off the scale, and clears the flag once it is back on', () => {
    const c = ctx();
    let edits = recordChange(
      [],
      el('a'),
      'padding-top',
      same('12px', '13.5px'),
      { from: 'pt-3', to: 'pt-[13.5px]', offScale: true },
      c,
    );
    expect(toPayload(edits)[0].changes).toEqual([
      { prop: 'padding-top', from: 'pt-3', to: 'pt-[13.5px]', offScale: true },
    ]);
    edits = recordChange(
      edits,
      el('a'),
      'padding-top',
      same('13.5px', '16px'),
      { from: 'pt-3', to: 'pt-4', offScale: false },
      c,
    );
    expect(toPayload(edits)[0].changes).toEqual([{ prop: 'padding-top', from: 'pt-3', to: 'pt-4' }]);
  });
});

describe('findEdit', () => {
  it('finds an edit by selector within its group, not across groups', () => {
    const c = ctx();
    const mirror = { ...el('a'), id: 'a-in-other-screen' };
    let edits = recordChange([], el('a'), 'gap', same('0px', '4px'), same('0px', '4px'), c);
    edits = recordChange(edits, mirror, 'gap', same('4px', '8px'), same('4px', '8px'), c);
    expect(edits).toHaveLength(1);
    expect(edits[0].edit.changes).toEqual([{ prop: 'gap', from: '0px', to: '8px' }]);
    edits = recordChange(edits, mirror, 'gap', same('0px', '2px'), same('0px', '2px'), c, null, 'v1', 'v1');
    expect(edits.map((t) => t.group)).toEqual(['', 'v1']);
  });

  it('matches an element across a #hash on the same page', () => {
    const c = ctx();
    const edits = recordChange(
      [],
      { ...el('a'), page: '/docs#intro' },
      'gap',
      same('0px', '4px'),
      same('0px', '4px'),
      c,
    );
    expect(findEdit(edits, { id: 'other', selector: el('a').selector, page: '/docs' })).toBe(edits[0]);
  });
});

describe('an edit that has been verified', () => {
  const verified = () => true;
  /** An edit of `a`'s font size, 14px to 16px (`text-sm` to `text-base`), as it was before it verified. */
  const first = (scope: Scope | null = null, id = 'a', group = '') =>
    recordChange(
      [],
      { ...el('a'), id },
      'font-size',
      same('14px', '16px'),
      { from: 'text-sm', to: scope ? 'md:text-base' : 'text-base' },
      ctx(),
      scope,
      'f',
      group,
    );

  it('starts over from what it left in the source when the same property changes again', () => {
    const edits = recordChange(
      first(),
      el('a'),
      'font-size',
      same('14px', '18px'), // the selection's snapshot is stale: it still shows the page as it was
      { from: 'text-sm', to: 'text-lg' },
      ctx(verified),
    );
    expect(edits).toHaveLength(1);
    expect(edits[0].edit.id).toBe('e_tst0_01');
    expect(edits[0].edit.changes).toEqual([{ prop: 'font-size', from: 'text-base', to: 'text-lg' }]);
    expect(edits[0].values[changeKey('font-size', null)]).toEqual({ from: '16px', to: '18px' });
  });

  it('tells its element as the selection has it now, since what it was found by is what the edit changed', () => {
    const now = { ...el('a'), classes: 'title text-base', html: '<h1 class="title text-base">' };
    const [edit] = recordChange(
      first(),
      now,
      'font-size',
      same('16px', '18px'),
      { from: 'text-base', to: 'text-lg' },
      ctx(verified),
    );
    expect(isTokenEdit(edit.edit) ? null : edit.edit.element).toMatchObject({ classes: now.classes, html: now.html });
    const [kept] = recordChange(first(), now, 'font-size', same('16px', '18px'), same('16px', '18px'), ctx());
    expect(isTokenEdit(kept.edit) ? null : kept.edit.element.classes).not.toEqual(now.classes);
  });

  it('is a real edit when the value goes back to the one before it', () => {
    const edits = recordChange(
      first(),
      el('a'),
      'font-size',
      same('16px', '14px'),
      { from: 'text-base', to: 'text-sm' },
      ctx(verified),
    );
    expect(edits[0].edit.changes).toEqual([{ prop: 'font-size', from: 'text-base', to: 'text-sm' }]);
    expect(edits[0].values[changeKey('font-size', null)]).toEqual({ from: '16px', to: '14px' });
  });

  it('is dropped when the value stays what the source has', () => {
    const edits = recordChange(
      first(),
      el('a'),
      'font-size',
      same('16px', '16px'),
      same('16px', '16px'),
      ctx(verified),
    );
    expect(edits).toEqual([]);
  });

  it('gives the value the source holds as the original of a property, not the first one', () => {
    expect(originalValue(first(), el('a'), 'font-size', null)).toBe('14px');
    expect(originalValue(first(), el('a'), 'font-size', null, '', verified)).toBe('16px');
  });

  it('keeps merging into the first from when it is not verified: unsent, pending, applied or failed', () => {
    const notYet = () => false;
    const edits = recordChange(
      first(),
      el('a'),
      'font-size',
      same('16px', '18px'),
      { from: 'text-base', to: 'text-lg' },
      ctx(notYet),
    );
    expect(edits[0].edit.changes).toEqual([{ prop: 'font-size', from: 'text-sm', to: 'text-lg' }]);
    expect(edits[0].values[changeKey('font-size', null)]).toEqual({ from: '14px', to: '18px' });
    expect(originalValue(edits, el('a'), 'font-size', null, '', notYet)).toBe('14px');
  });

  it('leaves out what else it changed, which the source holds too, and starts the next change of that from the source', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'font-size', same('14px', '16px'), same('14px', '16px'), c);
    edits = recordChange(edits, el('a'), 'margin-top', same('0px', '4px'), same('0px', '4px'), c);
    edits = recordChange(edits, el('a'), 'font-size', same('16px', '18px'), same('16px', '18px'), ctx(verified));
    expect(edits[0].edit.changes).toEqual([{ prop: 'font-size', from: '16px', to: '18px' }]);
    expect(edits[0].values[changeKey('margin-top', null)]).toBeUndefined();
    // It isn't verified now, and margin-top was never restated: back to 0px is a change from the 4px in source.
    edits = recordChange(
      edits,
      el('a'),
      'margin-top',
      same('4px', '0px'),
      same('4px', '0px'),
      ctx(() => false),
    );
    expect(edits[0].edit.changes).toEqual([
      { prop: 'font-size', from: '16px', to: '18px' },
      { prop: 'margin-top', from: '4px', to: '0px' },
    ]);
  });

  it('starts over only the breakpoint it was changed at, and takes the class it left there as the from', () => {
    const tablet = { breakpoint: 'Tablet', media: '(min-width: 768px)' };
    const edits = recordChange(
      first(tablet),
      el('a'),
      'font-size',
      same('14px', '20px'),
      { from: 'text-sm', to: 'md:text-xl' },
      ctx(verified),
      tablet,
      'f',
    );
    expect(edits[0].edit.changes).toEqual([{ prop: 'font-size', from: 'md:text-base', to: 'md:text-xl', ...tablet }]);
    expect(edits[0].values[changeKey('font-size', tablet.media)]).toEqual({ from: '16px', to: '20px' });
  });

  it("restarts the edit of the version it is in, and leaves another version's edit alone", () => {
    const both = [...first(null, 'a', ''), ...first(null, 'a~v1', 'v1')].map((t, i) => ({
      ...t,
      edit: { ...t.edit, id: `e_tst0_0${i + 1}` },
    }));
    const inVariant = (t: TrackedEdit) => t.group === 'v1';
    const change = (id: string, group: string, edits: TrackedEdit[]) =>
      recordChange(
        edits,
        { ...el('a'), id },
        'font-size',
        same('16px', '18px'),
        { from: 'text-base', to: 'text-lg' },
        ctx(inVariant),
        null,
        'f',
        group,
      );
    const next = change('a', '', both);
    expect(next[0].edit.changes[0]).toMatchObject({ from: 'text-sm', to: 'text-lg' });
    const later = change('a~v1', 'v1', next);
    expect(later[1].edit.changes[0]).toMatchObject({ from: 'text-base', to: 'text-lg' });
    expect(later[0]).toBe(next[0]);
  });
});

describe('a change that names tokens', () => {
  const choose = (edits: TrackedEdit[], to: string, token?: string, fromToken?: string, c = ctx()) =>
    recordChange(edits, el('a'), 'background-color', same('#feffee', to), { from: '#feffee', to, token, fromToken }, c);

  it('carries the token it uses and the one the value came from', () => {
    const edits = choose([], 'var(--card)', '--card', '--surface');
    expect(edits[0].edit.changes).toEqual([
      { prop: 'background-color', from: '#feffee', to: 'var(--card)', token: '--card', fromToken: '--surface' },
    ]);
    // The page's own token is kept with the value it was the token of, for the changes that come after.
    expect(edits[0].values[changeKey('background-color', null)]).toEqual({
      from: '#feffee',
      to: 'var(--card)',
      fromToken: '--surface',
    });
  });

  it('says nothing of a token the change has none of', () => {
    expect(choose([], '#ffffff').flatMap((t) => t.edit.changes)).toEqual([
      { prop: 'background-color', from: '#feffee', to: '#ffffff' },
    ]);
  });

  it('keeps the token the value first came from as the change moves on, and follows the token it uses', () => {
    let edits = choose([], 'var(--card)', '--card', '--surface');
    // The snapshot now shows the preview's token as the source; the first one stays.
    edits = choose(edits, '#ffffff', undefined, '--card');
    expect(edits[0].edit.changes[0]).toEqual({
      prop: 'background-color',
      from: '#feffee',
      to: '#ffffff',
      fromToken: '--surface',
    });
    edits = choose(edits, 'var(--raised)', '--raised', '--card');
    expect(edits[0].edit.changes[0]).toMatchObject({ to: 'var(--raised)', token: '--raised', fromToken: '--surface' });
  });

  it('is never off the scale, and drops with the change that goes back to the original', () => {
    const edits = choose([], 'var(--card)', '--card');
    expect(edits[0].edit.changes[0].offScale).toBeUndefined();
    expect(choose(edits, '#feffee')).toEqual([]);
  });

  it('starts over from the token a verified edit left in the source', () => {
    const edits = choose([], 'var(--card)', '--card', '--surface');
    const next = recordChange(
      edits,
      el('a'),
      'background-color',
      same('#feffee', '#000000'),
      { from: '#feffee', to: '#000000', fromToken: '--surface' },
      ctx(() => true),
    );
    expect(next[0].edit.changes).toEqual([
      { prop: 'background-color', from: 'var(--card)', to: '#000000', fromToken: '--card' },
    ]);
    expect(next[0].values[changeKey('background-color', null)]).toEqual({
      from: 'var(--card)',
      to: '#000000',
      fromToken: '--card',
    });
  });

  it('reads the page’s own token from the edit, not from a snapshot that shows a preview', () => {
    const tablet: Scope = { breakpoint: 'Tablet', media: '(min-width: 768px)' };
    const first = choose([], 'var(--danger)', '--danger', '--surface');
    // The same prop in another scope, measured while the first one's preview is on the page: it names --danger.
    const edits = recordChange(
      first,
      el('a'),
      'background-color',
      same('#feffee', '#000000'),
      { from: '#feffee', to: '#000000', fromToken: '--danger' },
      ctx(),
      tablet,
    );
    expect(edits[0].edit.changes[1]).toMatchObject({ to: '#000000', fromToken: '--surface', media: tablet.media });
    // And a raw preview, which hides the token altogether, loses nothing.
    const raw = recordChange(
      first,
      el('a'),
      'background-color',
      same('#feffee', '#111111'),
      { from: '#feffee', to: '#111111' },
      ctx(),
      tablet,
    );
    expect(raw[0].edit.changes[1].fromToken).toBe('--surface');
  });

  it('says what the page’s token was for a prop the edit has changed, and nothing for one it has not', () => {
    const edits = choose([], 'var(--card)', '--card', '--surface');
    expect(originalToken(edits, el('a'), 'background-color', null)).toEqual({ token: '--surface' });
    expect(
      originalToken(edits, el('a'), 'background-color', { breakpoint: 'Tablet', media: '(min-width: 768px)' }),
    ).toEqual({
      token: '--surface',
    });
    expect(originalToken(edits, el('a'), 'color', null)).toBeUndefined();
    const plain = choose([], '#ffffff');
    expect(originalToken(plain, el('a'), 'background-color', null)).toEqual({});
  });

  it('is no change when the token chosen is the one the value started from', () => {
    const first = choose([], 'var(--danger)', '--danger', '--brand');
    expect(first).toHaveLength(1);
    // The snapshot shows the preview: its token is --danger, and the page's own is --brand.
    expect(choose(first, 'var(--brand)', '--brand', '--danger')).toEqual([]);
  });

  it('keeps the other changes of an edit when one goes back to its token', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'font-size', same('14px', '16px'), same('14px', '16px'), c);
    edits = choose(edits, 'var(--danger)', '--danger', '--brand', c);
    edits = choose(edits, 'var(--brand)', '--brand', '--danger', c);
    expect(edits[0].edit.changes.map((x) => x.prop)).toEqual(['font-size']);
  });
});

describe('a radius changed corner by corner', () => {
  const card = { ...el('a'), classes: 'rounded-(--r)' };
  const radius = (edits: TrackedEdit[], value: string, to: string, fromToken?: string) =>
    recordChange(
      edits,
      card,
      'border-radius',
      { from: '12px', to: value, ...(fromToken && { fromToken }) },
      { from: 'rounded-(--r)', to },
      ctx(),
    );
  const kept = '0px var(--r) var(--r)';

  it('remembers the page’s token, and says it is replaced once no corner uses it', () => {
    let edits = radius([], kept, 'rounded-(--r) rounded-tl-none', '--r');
    expect(edits[0].edit.changes[0]).not.toHaveProperty('fromToken');
    edits = radius(edits, '8px', 'rounded-lg');
    expect(edits[0].edit.changes[0]).toMatchObject({ from: 'rounded-(--r)', to: 'rounded-lg', fromToken: '--r' });
  });

  it('keeps the first from, and leaves no edit once set back to the first value', () => {
    let edits = radius([], kept, 'rounded-(--r) rounded-tl-none', '--r');
    edits = radius(edits, '4px var(--r) var(--r)', 'rounded-(--r) rounded-tl-sm');
    expect(edits[0].edit.changes[0]).toMatchObject({ from: 'rounded-(--r)', to: 'rounded-(--r) rounded-tl-sm' });
    expect(edits[0].values[changeKey('border-radius', null)]).toMatchObject({ from: '12px' });
    expect(radius(edits, '12px', 'rounded-xl')).toEqual([]);
  });

  it('still knows the token once verified, where some corners were left on it', () => {
    const first = radius([], kept, 'rounded-(--r) rounded-tl-none', '--r');
    const edits = recordChange(
      first,
      card,
      'border-radius',
      same('0px 12px 12px', '12px'),
      { from: 'rounded-(--r) rounded-tl-none', to: 'rounded-xl' },
      ctx(() => true),
    );
    expect(edits[0].edit.changes[0]).toMatchObject({ to: 'rounded-xl', fromToken: '--r' });
  });

  it('is nothing once its classes are the ones it came from', () => {
    const edits = radius([], kept, 'rounded-(--r) rounded-tl-none', '--r');
    expect(radius(edits, 'var(--r)', 'rounded-(--r)')).toEqual([]);
  });

  it('stays where a variant’s class is over it, though the classes are the same', () => {
    const payload = { from: 'rounded-(--r)', to: 'rounded-(--r)', overriddenBy: 'md:rounded-none' };
    const edits = recordChange([], card, 'border-radius', same('0px', 'var(--r)'), payload, ctx());
    expect(edits).toHaveLength(1);
  });
});
