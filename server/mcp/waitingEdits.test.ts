import { describe, expect, it } from 'vitest';
import type { Edit } from '../../src/shared/edit.ts';
import type { ElementSnapshot } from '../../src/shared/protocol.ts';
import { ADDED_UNUSED } from '../../src/shell/addedCheck.ts';
import { editPagesFor, NO_ROUTES } from '../../src/shell/editPages.ts';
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

describe('dressFor on a param route', () => {
  const pages = editPagesFor({ paths: ['/orders/new'], patterns: ['/orders/:id'] });
  const html = (t: TrackedEdit, text: string): TrackedEdit =>
    ({ ...t, edit: { ...t.edit, element: { ...t.edit.element, html: text } } }) as TrackedEdit;

  it('wears an edit made on another address, on an element of its kind only', () => {
    const one = html(edit('main > h1', '/orders/1'), '<h1 class="title md:p-4">Order 1</h1>');
    const { css, find } = dressFor([one], lookUp(), '/orders/2', pages);
    expect(css).toBe('main > h1:where(h1[class~="title"][class~="md:p-4"]) { gap: 4px !important; }');
    expect(find).toEqual(['main > h1:where(h1[class~="title"][class~="md:p-4"])']);
    expect(dressFor([one], lookUp(), '/orders/1', pages).css).toBe('main > h1 { gap: 4px !important; }');
    for (const [page, known] of [
      ['/orders/new', pages],
      ['/orders/2', NO_ROUTES],
    ] as const)
      expect(dressFor([one], lookUp(), page, known).css).toBe('');
  });

  it("lets the page's own edit of an element have the last word", () => {
    const [own, other] = [edit('h1', '/orders/2', '8px'), html(edit('h1', '/orders/1', '2px'), '<h1>1</h1>')];
    expect(dressFor([own, other], lookUp(), '/orders/2', pages).css.split('\n')).toEqual([
      'h1:where(h1) { gap: 2px !important; }',
      'h1 { gap: 8px !important; }',
    ]);
  });

  it('leaves out one whose kind was not kept, a verified one and one inside another record it cannot name', () => {
    const cut = html(edit('h1', '/orders/1'), '<h1 class="tit');
    const done = edit('h1', '/orders/1');
    expect(dressFor([cut], lookUp(), '/orders/2', pages).css).toBe('');
    expect(dressFor([done], lookUp(sentAs(done, 'verified')), '/orders/2', pages).css).toBe('');
  });
});

describe('wearNote', () => {
  it('says a change for every instance of a component is only on the element it was made on', () => {
    const only = { css: '', tokens: [], shadow: [], find: [], unsent: 1, sent: 0, leftOut: 0, everywhere: 1 };
    const said = wearNote(only as never, true, 0);
    expect(said).toMatch(/1 goes to every instance of a component and shows only on the element it was made on/);
    expect(wearNote({ ...only, everywhere: 0 } as never, true, 0)).not.toContain('instance');
  });

  const dress = { css: 'x', shadow: [], tokens: [], find: ['.a', '.b'], unsent: 1, sent: 1, leftOut: 0, everywhere: 0 };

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

describe('dressFor with a new token verified and used by no page', () => {
  const added = recordToken([], { name: '--clay', from: '', to: '#cd6f49', added: true }, ctx)[0];
  const second = recordToken([], { name: '--action', from: '', to: 'var(--clay)', added: true }, ctx)[0];
  const unused = (t: TrackedEdit): Edit => ({ ...t.edit, status: 'verified', reason: ADDED_UNUSED });
  const fill = (token: string) =>
    recordChange(
      [],
      el('.a'),
      'background-color',
      { from: '#fff', to: `var(${token})` },
      { from: '#fff', to: `var(${token})`, token },
      ctx,
      null,
      'f_home',
    )[0];

  it('wears it where a waiting edit uses it, without counting it as waiting', () => {
    const dress = dressFor([added, fill('--clay')], lookUp(unused(added)), '/');
    expect(dress.tokens).toEqual([{ name: '--clay', value: '#cd6f49' }]);
    expect(dress).toMatchObject({ unsent: 1, sent: 0, leftOut: 0 });
  });

  it('follows a new token that points at it', () => {
    const dress = dressFor([added, second, fill('--action')], lookUp(unused(added), unused(second)), '/');
    expect(dress.tokens.map((t) => t.name)).toEqual(['--clay', '--action']);
  });

  it('leaves it out with nothing waiting that uses it, or once a page does', () => {
    expect(dressFor([added, edit('.a')], lookUp(unused(added)), '/').tokens).toEqual([]);
    const declared = { ...added.edit, status: 'verified' as const };
    expect(dressFor([added, fill('--clay')], lookUp(declared), '/').tokens).toEqual([]);
  });
});
