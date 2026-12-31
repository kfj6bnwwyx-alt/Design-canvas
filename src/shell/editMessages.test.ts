import { describe, expect, it, vi } from 'vitest';
import type { Scope } from '../model/edits.ts';
import type { Change } from '../shared/edit.ts';
import { changedIn, offScaleIn, overriddenIn, replacedIn, setStyleMessage, valuesFor } from './editMessages.ts';
import { rawCss } from './scaleCore.ts';
import { tailwindScale } from './scaleTailwind.ts';

const change = (prop: string, offScale?: true): Change => ({ prop, from: '1px', to: '2px', offScale });

describe('setStyleMessage', () => {
  const el = { selector: 'main > p', text: 'Hello', html: '<p>Hello</p>' };

  it('names the element by what finds it again, and carries the value and the scope’s media', () => {
    expect(setStyleMessage(el, 'e1', 'padding-top', '12px', { breakpoint: 'md', media: '(min-width: 768px)' })).toEqual(
      {
        type: 'set-style',
        id: 'e1',
        selector: 'main > p',
        text: 'Hello',
        html: '<p>Hello</p>',
        prop: 'padding-top',
        value: '12px',
        media: '(min-width: 768px)',
      },
    );
  });

  it('has no media outside a scope, and a null value takes the preview off', () => {
    const msg = setStyleMessage(el, 'e1', 'opacity', null, null);
    expect(msg.value).toBeNull();
    expect(msg.media).toBeNull();
  });
});

describe('valuesFor', () => {
  it('says what the change is as CSS, from what the page really has', () => {
    const { css } = valuesFor(rawCss, { classes: '' }, 'padding-top', '8px', '12px', null);
    expect(css).toEqual({ from: '8px', to: '12px' });
  });

  it('puts it in the project’s terms for Claude: the class that sets it today, else the real value', () => {
    const scale = {
      ...rawCss,
      current: vi.fn(() => 'pt-2'),
      describe: vi.fn(() => 'pt-3'),
      onScale: vi.fn(() => true),
    };
    const { payload } = valuesFor(scale, { classes: 'pt-2 flex' }, 'padding-top', '8px', '12px', null);
    expect(payload).toEqual({ from: 'pt-2', to: 'pt-3', offScale: false });
    expect(scale.current).toHaveBeenCalledWith('padding-top', 'pt-2 flex', null);

    const none = { ...scale, current: () => null };
    expect(valuesFor(none, { classes: '' }, 'padding-top', '8px', '12px', null).payload.from).toBe('8px');
  });

  it('tells the scale the class and the value it is changing from', () => {
    const scale = { ...rawCss, current: () => 'bg-brand/50', describe: vi.fn(() => 'bg-brand/30') };
    valuesFor(scale, { classes: 'bg-brand/50' }, 'background-color', 'rgba(1, 2, 3, 0.5)', 'rgba(1, 2, 3, 0.3)', null);
    expect(scale.describe).toHaveBeenCalledWith('background-color', 'rgba(1, 2, 3, 0.3)', null, {
      cls: 'bg-brand/50',
      value: 'rgba(1, 2, 3, 0.5)',
    });
  });

  it('flags a value off the scale', () => {
    const scale = { ...rawCss, onScale: () => false };
    expect(valuesFor(scale, { classes: '' }, 'padding-top', '8px', '13px', null).payload.offScale).toBe(true);
  });
});

describe('valuesFor with a token', () => {
  const scale = { ...rawCss, onScale: () => false };

  it('names the token a chosen var() is, and is never off the scale', () => {
    const { css, payload } = valuesFor(scale, { classes: '' }, 'background-color', '#feffee', 'var(--card)', null);
    expect(css).toEqual({ from: '#feffee', to: 'var(--card)' });
    expect(payload).toEqual({ from: '#feffee', to: 'var(--card)', offScale: false, token: '--card' });
  });

  it('names the token the value came from, as the snapshot read it', () => {
    const el = { classes: '', tokens: { 'background-color': '--surface' } as const };
    expect(valuesFor(rawCss, el, 'background-color', '#feffee', '#ffffff', null).payload.fromToken).toBe('--surface');
    expect(valuesFor(rawCss, el, 'color', '#000000', '#111111', null).payload.fromToken).toBeUndefined();
    expect(valuesFor(rawCss, el, 'background-color', '#feffee', 'var(--card)', null).payload).toMatchObject({
      token: '--card',
      fromToken: '--surface',
    });
  });

  it('does not take a calc() or a var() with a fallback for a token', () => {
    expect(valuesFor(scale, { classes: '' }, 'padding-top', '8px', 'calc(var(--s) * 2)', null).payload).toMatchObject({
      offScale: true,
      token: undefined,
    });
    expect(
      valuesFor(rawCss, { classes: '' }, 'padding-top', '8px', 'var(--s, 4px)', null).payload.token,
    ).toBeUndefined();
  });
});

describe('valuesFor on a theme class', () => {
  // `text-lg` to `text-xl` in Tailwind 4 is one theme variable for another: nothing is replaced by a plain value.
  const scale = { ...rawCss, describe: () => 'text-xl', onScale: () => true, themeToken: () => '--text-xl' };

  it('names the theme variable the new class is, beside the one the page used', () => {
    const el = { classes: 'text-lg', tokens: { 'font-size': '--text-lg' } as const };
    const { payload } = valuesFor(scale, el, 'font-size', '18px', '20px', null);
    expect(payload).toEqual({
      from: '18px',
      to: 'text-xl',
      offScale: false,
      token: '--text-xl',
      fromToken: '--text-lg',
    });
    expect(replacedIn([{ prop: 'font-size', ...payload } as Change])).toEqual(new Map());
  });
});

describe('replacedIn', () => {
  it('lists the props whose change had a token and now has none', () => {
    const changes: Change[] = [
      { prop: 'background-color', from: '#fff', to: '#eee', fromToken: '--surface' },
      { prop: 'color', from: '#000', to: 'var(--ink-2)', token: '--ink-2', fromToken: '--ink' },
      { prop: 'padding-top', from: '1px', to: '2px' },
    ];
    expect([...replacedIn(changes).entries()]).toEqual([['background-color', '--surface']]);
  });
});

describe('changedIn and offScaleIn', () => {
  const changes = [change('padding-top', true), change('color'), change('padding-top'), change('margin-top', true)];

  it('lists each prop changed once', () => {
    expect([...changedIn(changes)].sort()).toEqual(['color', 'margin-top', 'padding-top']);
  });

  it('lists the props whose value is off the scale', () => {
    expect([...offScaleIn(changes)].sort()).toEqual(['margin-top', 'padding-top']);
    expect(offScaleIn([change('color')]).size).toBe(0);
  });

  it('is empty for no changes', () => {
    expect(changedIn([]).size).toBe(0);
    expect(offScaleIn([]).size).toBe(0);
  });
});

describe('valuesFor on an element a width variant overrides', () => {
  const tw = tailwindScale({ version: 4 });
  const el = { classes: 'p-2 md:p-6', tokens: undefined };
  const call = (scope: Scope | null, width?: number) =>
    valuesFor(tw, el, 'padding-top', '24px', '16px', scope, undefined, width).payload;

  it('names the variant class in force at the screen’s width', () => {
    expect(call(null, 1000)).toMatchObject({ from: 'p-2', to: 'pt-4', overriddenBy: 'md:p-6' });
  });

  it('names none where the base class is in force, with no width, or for a scoped edit', () => {
    expect(call(null, 390).overriddenBy).toBeUndefined();
    expect(call(null).overriddenBy).toBeUndefined();
    const scope = { breakpoint: 'Tablet', media: '(min-width: 768px) and (max-width: 1279.98px)' };
    expect(call(scope, 1000).overriddenBy).toBeUndefined();
  });
});

describe('overriddenIn', () => {
  it('maps each changed prop to the variant class that overrides it', () => {
    const a: Change = { prop: 'padding-top', from: 'p-2', to: 'p-4', overriddenBy: 'md:p-6' };
    expect(overriddenIn([a, change('color')])).toEqual(new Map([['padding-top', 'md:p-6']]));
  });
});

describe('valuesFor on a v4 variable shorthand with an alpha', () => {
  const tw = tailwindScale({ version: 4 });
  const el = { classes: 'bg-(--surface)/50', tokens: { 'background-color': '--surface' } as never };

  it('keeps the shorthand and does not say a token was replaced', () => {
    const { payload } = valuesFor(
      tw,
      el,
      'background-color',
      'rgba(31, 111, 235, 0.5)',
      'rgba(31, 111, 235, 0.3)',
      null,
    );
    expect(payload).toMatchObject({ from: 'bg-(--surface)/50', to: 'bg-(--surface)/30' });
    expect(payload.fromToken).toBeUndefined();
  });

  it('still says a token was replaced when the new class does not use it', () => {
    const { payload } = valuesFor(tw, el, 'background-color', 'rgba(31, 111, 235, 0.5)', 'rgba(200, 0, 0, 0.3)', null);
    expect(payload.fromToken).toBe('--surface');
  });
});

describe('a class under a variant in force', () => {
  const scale = tailwindScale({ version: 4, spacing: {}, breakpoints: { md: 768 } } as never);
  const el = { classes: 'p-2 dark:p-6 hover:p-8', tokens: undefined };
  const overridden = (variantSet: Record<string, string> | undefined, width = 1280) =>
    valuesFor(scale, { ...el, variantSet }, 'padding-top', '8px', '16px', null, undefined, width).payload.overriddenBy;

  it('is named when the page says it sets the prop here', () => {
    expect(overridden({ 'padding-top': 'dark:p-6' })).toBe('dark:p-6');
    expect(overridden(undefined)).toBeUndefined();
  });

  it('leaves a width variant to be told from the width', () => {
    expect(overridden({ 'padding-top': 'md:p-6' }, 375)).toBeUndefined();
  });
});

describe('valuesFor a radius with corners', () => {
  const scale = tailwindScale({ version: 4 });
  const el = { classes: 'rounded-(--card-radius)', tokens: { 'border-radius': '--card-radius' } };
  const change = (value: string) => valuesFor(scale, el, 'border-radius', '12px', value, null);

  it('says nothing of a token the other corners still use', () => {
    const { css, payload } = change('0px var(--card-radius) var(--card-radius)');
    expect(payload.token).toBeUndefined();
    expect(payload.fromToken).toBeUndefined();
    // The page's own token is still told, so that the edit remembers it.
    expect(css.fromToken).toBe('--card-radius');
  });

  it('says which token a value with no trace of it replaces', () => {
    expect(change('0px 8px 8px').payload.fromToken).toBe('--card-radius');
  });
});
