import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { editPagesFor } from '../model/editPages.ts';
import { formatEditId, recordChange, type TrackedEdit } from '../model/edits.ts';
import { DEVICES } from '../model/viewport.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { tailwindScale } from './scaleTailwind.ts';
import { shadowedBy, unshowable } from './variantOverride.ts';
import { differences, notFoundOn, plan, sameValue } from './verify.ts';

const el = { id: 'x', selector: '.h', classes: 'py-3', text: 'Hi', html: '', page: '/orders' } as ElementSnapshot;
const ctx = { framework: 'react' as const, css: 'tailwind' as const, idFor: () => formatEditId(1, 'tst0') };
const tablet = DEVICES.find((d) => d.name === 'Tablet') ?? DEVICES[0];
const frame = (id: string, path: string, device: string): FrameModel => ({ id, path, device, x: 0, y: 0 });

function editWith(scoped: boolean): TrackedEdit {
  let list: TrackedEdit[] = recordChange(
    [],
    el,
    'padding-top',
    { from: '12px', to: '16px' },
    { from: 'py-3', to: 'pt-4' },
    ctx,
  );
  if (scoped) {
    list = recordChange(
      list,
      el,
      'padding-top',
      { from: '12px', to: '24px' },
      { from: 'py-3', to: 'md:max-xl:pt-6' },
      ctx,
      { breakpoint: 'Tablet', media: tablet.media },
    );
  }
  return list[0];
}

describe('plan', () => {
  const frames = [frame('a', '/orders', 'Laptop'), frame('b', '/orders#x', 'Tablet'), frame('c', '/', 'Laptop')];
  const all = { a: true, b: true, c: true };

  it("checks an edit only where it shows: its variant, or the screens that aren't variants", () => {
    const variant = { ...frame('v', '/orders', 'Laptop'), variant: { name: 'V', of: 'a' } };
    const screens = [frame('a', '/orders', 'Laptop'), variant];
    const on = { a: true, v: true };
    const ofVariant = { ...editWith(false), group: 'v' };
    const shared = { ...editWith(false), group: '' };
    expect(plan(ofVariant, screens, on)?.map((c) => c.frameId)).toEqual(['v']);
    expect(plan(shared, screens, on)?.map((c) => c.frameId)).toEqual(['a']);
  });

  it('checks every connected screen on the page', () => {
    expect(plan(editWith(false), frames, all)).toEqual([
      { frameId: 'a', expected: { 'padding-top': '16px' } },
      { frameId: 'b', expected: { 'padding-top': '16px' } },
    ]);
  });

  it('checks a breakpoint change only at that device, where it wins over the all-widths one', () => {
    expect(plan(editWith(true), frames, all)).toEqual([
      { frameId: 'a', expected: { 'padding-top': '16px' } },
      { frameId: 'b', expected: { 'padding-top': '24px' } },
    ]);
  });

  it('waits when the page, or the device a change needs, is not on screen', () => {
    expect(plan(editWith(false), [frame('c', '/', 'Laptop')], { c: true })).toBeNull();
    expect(plan(editWith(true), [frame('a', '/orders', 'Laptop')], { a: true })).toBeNull();
    expect(plan(editWith(false), frames, { c: true })).toBeNull();
  });

  describe('a change a width variant class shadows', () => {
    const tw = tailwindScale({ version: 4 });
    const shadowed = shadowedBy(tw);
    const shadowedEdit = (): TrackedEdit => {
      const edit = editWith(false);
      edit.edit.changes[0] = { ...edit.edit.changes[0], from: 'p-2', to: 'p-4', overriddenBy: 'md:p-6' };
      return edit;
    };
    const wide = [frame('a', '/orders', 'Laptop'), frame('b', '/orders', 'Tablet')];
    const mixed = [...wide, frame('m', '/orders', 'Mobile')];

    it('is checked only in the screens where the variant does not apply', () => {
      expect(plan(shadowedEdit(), mixed, { a: true, b: true, m: true }, shadowed)).toEqual([
        { frameId: 'm', expected: { 'padding-top': '16px' } },
      ]);
    });

    it('has no screen to check in when the variant applies in every open one, so it is left applied', () => {
      expect(plan(shadowedEdit(), wide, { a: true, b: true }, shadowed)).toBeNull();
      expect(unshowable(shadowedEdit(), wide, shadowed)).toBe(true);
      expect(unshowable(shadowedEdit(), mixed, shadowed)).toBe(false);
      expect(unshowable(shadowedEdit(), [], shadowed)).toBe(false);
      expect(unshowable(editWith(false), wide, shadowed)).toBe(false);
    });

    it('is checked everywhere when nothing says it is shadowed', () => {
      expect(plan(shadowedEdit(), wide, { a: true, b: true })?.length).toBe(2);
    });
  });
});

describe('sameValue', () => {
  it('allows half a pixel on lengths', () => {
    expect(sameValue('padding-top', '16px', '16.4px')).toBe(true);
    expect(sameValue('padding-top', '16px', '17px')).toBe(false);
    expect(sameValue('padding-top', '0', '0px')).toBe(true);
    expect(sameValue('gap', '8px 4px', '8.2px 4px')).toBe(true);
    expect(sameValue('gap', '8px 4px', '8px')).toBe(false);
  });

  it('compares a keyword exactly', () => {
    expect(sameValue('display', 'flex', 'flex')).toBe(true);
    expect(sameValue('display', 'flex', 'block')).toBe(false);
  });

  it('reads weights by number or name', () => {
    expect(sameValue('font-weight', '600', '600')).toBe(true);
    expect(sameValue('font-weight', '600', '700')).toBe(false);
    expect(sameValue('font-weight', 'bold', '700')).toBe(true);
    expect(sameValue('font-weight', 'normal', '400')).toBe(true);
  });

  it('reads opacity as a percent or a number', () => {
    expect(sameValue('opacity', '50%', '0.5')).toBe(true);
    expect(sameValue('opacity', '0.5', '0.502')).toBe(true);
    expect(sameValue('opacity', '0.5', '0.6')).toBe(false);
  });

  it('compares colours by how they look, across spaces', () => {
    expect(sameValue('color', '#ff0000', 'rgb(255, 0, 0)')).toBe(true);
    expect(sameValue('color', 'rgb(251, 44, 54)', 'oklch(0.637 0.237 25.331)')).toBe(true);
    expect(sameValue('color', 'rgb(255, 0, 0)', 'oklch(0.637 0.237 25.331)')).toBe(false);
    expect(sameValue('background-color', 'rgba(0, 0, 0, 0.5)', 'rgb(0, 0, 0)')).toBe(false);
    // Not without the page: this comes back from it as rgb().
    expect(sameValue('color', 'red', 'rgb(255, 0, 0)')).toBe(false);
  });
});

describe('differences', () => {
  it('describes each difference for the failure reason', () => {
    expect(
      differences({ 'padding-top': '16px', 'font-weight': '600' }, { 'padding-top': '12px', 'font-weight': '600' }),
    ).toEqual(['padding-top: wanted 16px, got 12px']);
    expect(differences({ gap: '8px' }, {})).toEqual(['gap: wanted 8px, got nothing']);
  });

  it('uses what the page says a value comes to', () => {
    const wanted = (computed: string) => ({ computed });
    expect(
      differences({ 'padding-top': '1rem' }, { 'padding-top': '16px' }, { 'padding-top': wanted('16px') }),
    ).toEqual([]);
    expect(differences({ width: '50%' }, { width: '600px' }, { width: wanted('600px') })).toEqual([]);
    expect(differences({ width: '100%' }, { width: '600px' }, { width: wanted('1200px') })).toEqual([
      'width: wanted 100% (1200px here), got 600px',
    ]);
    expect(differences({ 'line-height': '1.5' }, { 'line-height': '24px' }, { 'line-height': wanted('24px') })).toEqual(
      [],
    );
    expect(differences({ color: 'red' }, { color: 'rgb(255, 0, 0)' }, { color: wanted('rgb(255, 0, 0)') })).toEqual([]);
    expect(
      differences({ 'font-weight': 'bolder' }, { 'font-weight': '700' }, { 'font-weight': wanted('700') }),
    ).toEqual([]);
  });

  it('compares a mapped palette class with the colour asked for', () => {
    const got = { 'background-color': 'oklch(0.637 0.237 25.331)' };
    expect(differences({ 'background-color': 'rgb(251, 44, 54)' }, got)).toEqual([]);
    expect(differences({ 'background-color': 'rgb(255, 0, 0)' }, got)).toHaveLength(1);
  });

  it('needs no page for values it can read itself', () => {
    const unresolved = { unresolved: 'something holds it' };
    expect(differences({ 'font-weight': 'bold' }, { 'font-weight': '700' }, { 'font-weight': unresolved })).toEqual([]);
    expect(differences({ opacity: '50%' }, { opacity: '0.5' }, { opacity: unresolved })).toEqual([]);
    expect(differences({ color: '#ff0000' }, { color: 'rgb(255, 0, 0)' }, { color: unresolved })).toEqual([]);
    expect(differences({ 'padding-top': '16px' }, { 'padding-top': '16px' }, { 'padding-top': unresolved })).toEqual(
      [],
    );
  });

  it("says so when the page can't resolve a value", () => {
    expect(
      differences({ 'line-height': '1.5' }, { 'line-height': '24px' }, { 'line-height': { unresolved: 'nope' } }),
    ).toEqual(["line-height: wanted 1.5, got 24px. Can't tell what 1.5 comes to here: nope"]);
  });
});

describe('an edit whose value is a token', () => {
  const wanted = { 'background-color': { computed: 'rgb(255, 254, 238)' } };

  it('verifies when the page, now using the token, shows what the token comes to', () => {
    expect(
      differences({ 'background-color': 'var(--card)' }, { 'background-color': 'rgb(255, 254, 238)' }, wanted),
    ).toEqual([]);
    expect(
      differences(
        { 'padding-top': 'var(--pad)' },
        { 'padding-top': '16.2px' },
        { 'padding-top': { computed: '16px' } },
      ),
    ).toEqual([]);
  });

  it('fails, saying so, when the source ends up with another colour', () => {
    expect(differences({ 'background-color': 'var(--card)' }, { 'background-color': 'rgb(0, 0, 0)' }, wanted)).toEqual([
      'background-color: wanted var(--card) (rgb(255, 254, 238) here), got rgb(0, 0, 0)',
    ]);
  });

  it('fails when the page cannot say what the token comes to and shows something else', () => {
    const [reason] = differences(
      { gap: 'var(--g)' },
      { gap: '4px' },
      { gap: { unresolved: 'an !important rule holds this property' } },
    );
    expect(reason).toMatch(/gap: wanted var\(--g\), got 4px/);
  });
});

describe('notFoundOn', () => {
  it('names the page, and says a dialog or menu opened by a click is lost when the page reloads', () => {
    expect(notFoundOn('/orders/1')).toBe(
      'element not found on /orders/1 (if it sits in a dialog or menu opened by a click, the page lost that when it reloaded: open it again and resend)',
    );
  });
});

describe('plan on a param route', () => {
  const pages = editPagesFor({ paths: [], patterns: ['/orders/:id'] });
  const t = (scoped = false): TrackedEdit => {
    const made = editWith(scoped);
    return { ...made, edit: { ...made.edit, element: { ...made.edit.element, page: '/orders/1' } } } as TrackedEdit;
  };
  const [one, two, tab] = [
    frame('a', '/orders/1', 'Laptop'),
    frame('b', '/orders/2', 'Laptop'),
    frame('t', '/orders/2', 'Tablet'),
  ];
  const on = { a: true, b: true, t: true };

  it('looks at the other addresses beside its own, which are marked as such', () => {
    expect(plan(t(), [one, two, frame('n', '/orders', 'Laptop')], { ...on, n: true }, undefined, pages)).toEqual([
      { frameId: 'a', expected: { 'padding-top': '16px' } },
      { frameId: 'b', expected: { 'padding-top': '16px' }, sibling: '/orders/2' },
    ]);
    expect(plan(t(), [one, two], on)?.map((c) => c.frameId)).toEqual(['a']);
  });

  it('has another address stand in where its own is not open, or not at the device a change is for', () => {
    expect(plan(t(), [two], on, undefined, pages)).toEqual([
      { frameId: 'b', expected: { 'padding-top': '16px' }, sibling: '/orders/2', alone: ['padding-top'] },
    ]);
    expect(plan(t(), [two], on)).toBeNull();
    expect(plan(t(true), [one, two], on, undefined, pages)).toBeNull();
    expect(plan(t(true), [one, tab], on, undefined, pages)).toEqual([
      { frameId: 'a', expected: { 'padding-top': '16px' } },
      { frameId: 't', expected: { 'padding-top': '24px' }, sibling: '/orders/2', alone: ['padding-top'] },
    ]);
  });

  it("leaves out a variant's screens, and those that aren't connected", () => {
    const v = { ...two, id: 'v', variant: { name: 'V', of: 'a' } };
    expect(plan(t(), [one, v, two], { a: true, v: true }, undefined, pages)?.map((c) => c.frameId)).toEqual(['a']);
  });
});
