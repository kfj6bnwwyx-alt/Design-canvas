import { describe, expect, it } from 'vitest';
import type { Edit } from '../../src/shared/edit.ts';
import type { ElementSnapshot } from '../../src/shared/protocol.ts';
import { formatEditId, recordChange, type TrackedEdit } from '../../src/shell/edits.ts';
import { recordToken } from '../../src/shell/tokenEdits.ts';
import { dressFor, wearNote } from './waitingEdits.ts';

const el = (selector: string, page = '/') =>
  ({ id: selector, selector, classes: 'h', text: 'Hi', html: '<div></div>', page }) as ElementSnapshot;
let n = 0;
const ctx = { framework: 'react' as const, css: 'none' as const, idFor: () => formatEditId(++n, 'tst0') };
const pair = (to: string) => ({ from: '0px', to });
const edit = (selector: string, page = '/', to = '4px') =>
  recordChange([], el(selector, page), 'gap', pair(to), pair(to), ctx, null, 'f_home')[0];

const sentAs = (t: TrackedEdit, status: Edit['status']): Edit => ({ ...t.edit, status });
const lookUp =
  (...list: Edit[]) =>
  (id: string) =>
    list.find((e) => e.id === id);

describe('dressFor', () => {
  it('wears what isn’t sent and what is sent and not verified, never what is verified', () => {
    const [a, b, c, d] = ['.a', '.b', '.c', '.d'].map((s) => edit(s));
    const dress = dressFor(
      [a, b, c, d],
      lookUp(sentAs(b, 'pending'), sentAs(c, 'applied'), sentAs(d, 'verified')),
      '/',
    );
    expect(dress.find).toEqual(['.a', '.b', '.c']);
    expect(dress).toMatchObject({ unsent: 1, sent: 2 });
    expect(dress.css).not.toContain('.d ');
  });

  it('wears an edit changed since it was verified, which is waiting again', () => {
    const before = edit('.a');
    const changed = { ...edit('.a', '/', '8px'), edit: { ...edit('.a', '/', '8px').edit, id: before.edit.id } };
    const dress = dressFor([changed], lookUp(sentAs(before, 'verified')), '/');
    expect(dress.css).toContain('gap: 8px');
    expect(dress).toMatchObject({ unsent: 1, sent: 0 });
  });

  it('never wears a version not chosen, another page’s edit, or a variant’s that was never sent', () => {
    const rejected = { ...edit('.n'), notChosen: true as const };
    const elsewhere = edit('.e', '/pricing');
    const variant = { ...edit('.v'), group: 'v1' };
    expect(dressFor([rejected, elsewhere, variant], lookUp(), '/').css).toBe('');
  });

  it('wears a variant’s edit once that version is sent', () => {
    const variant = { ...edit('.v'), group: 'v1' };
    expect(dressFor([variant], lookUp(sentAs(variant, 'pending')), '/').find).toEqual(['.v']);
  });

  it('wears a token’s edit on every page, and counts unsafe values as not on the picture', () => {
    const unsafe = edit('.u', '/', 'url(x)');
    const token = recordToken([], { name: '--brand', to: '#ff0000', from: '#000000' }, ctx)[0];
    const dress = dressFor([unsafe, token], lookUp(), '/pricing');
    expect(dress).toMatchObject({ unsent: 1, leftOut: 0, find: [] });
    // A token's value is not in the stylesheet: the canvas's preview puts it on the picture, after the page is up.
    expect(dress.tokens).toEqual([{ name: '--brand', value: '#ff0000' }]);
    expect(dress.css).toBe('');
    expect(dressFor([unsafe], lookUp(), '/')).toMatchObject({ css: '', leftOut: 1 });
  });
});

describe('wearNote', () => {
  const dress = { css: 'x', shadow: [], tokens: [], find: ['.a', '.b'], unsent: 1, sent: 1, leftOut: 0 };

  it('says how many the picture wears, that it can’t check source, and how to get the plain page', () => {
    const note = wearNote(dress, true, 0);
    expect(note).toContain('wears 2 edits waiting in the canvas (1 not sent to you, 1 sent and not yet verified)');
    expect(note).toContain('edits: false');
  });

  it('says what the plain picture leaves out, and nothing when nothing waits', () => {
    expect(wearNote(dress, false, 0)).toContain('2 edits waiting');
    expect(wearNote({ ...dress, find: [], unsent: 0, sent: 0 }, true, 0)).toBeNull();
  });

  it('says what could not be put on it', () => {
    expect(wearNote({ ...dress, leftOut: 2 }, true, 1)).toMatch(/1 .*not found[\s\S]*2 .*couldn’t/);
  });
});
