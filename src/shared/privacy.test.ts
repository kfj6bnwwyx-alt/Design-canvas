import { describe, expect, it } from 'vitest';
import {
  hasPrivateMark,
  isMasked,
  keptUnderMark,
  layoutStyle,
  maskText,
  metaContent,
  openingTag,
  openValue,
  publicPage,
  saysPrivate,
  secretName,
  stateBlob,
  valueLeftOut,
} from './privacy.ts';

describe('secretName', () => {
  it('finds a secret inside a name run together, as HTML lowercases it', () => {
    for (const name of [
      'data-accesstoken',
      'data-accessToken',
      'data-sessionid',
      'data-csrftoken',
      'x-csrftoken',
      'data-jwt',
      'data-id-jwt',
      'data-private-key',
      'data-privatekey',
      'data-api-key',
      'data-apikey',
      'data-refreshtoken',
      'data-client-secret',
      'data-auth',
      'data-auth-token',
      'data-session-id',
      'data-session',
      'data-password',
      'data-passwd',
      'data-nonce',
      'data-xsrf',
      'data-email',
      'data-user-email',
      'data-bearer',
      'data-access-key',
      'data-signature',
      'data-sid',
      'data-password-hash',
    ])
      expect(secretName(name), name).toBe(true);
  });

  it('keeps auth and session whole words, so ordinary names stay', () => {
    for (const name of [
      'data-author',
      'data-authority',
      'data-sessions',
      'data-footprint',
      'data-kind',
      'data-page-size',
    ])
      expect(secretName(name), name).toBe(false);
  });
});

describe('stateBlob', () => {
  it("is a framework's page state written into an attribute, not something shown", () => {
    expect(stateBlob('data-page', '{"component":"Shop","props":{"user":{"email":"a@b.c"}}}')).toBe(true);
    expect(stateBlob('data-state', `{"a":"${'x'.repeat(2000)}"}`)).toBe(true);
    expect(stateBlob('data-state', '{"open":true}')).toBe(false);
    expect(stateBlob('data-user', '{"id":1,"apiToken":"abc"}')).toBe(true);
    expect(stateBlob('class', 'card')).toBe(false);
  });
});

describe('metaContent', () => {
  it('takes the query off an address, whole or from the root, and leaves other text alone', () => {
    expect(metaContent('https://cdn.example.com/a.png?sig=1#x')).toBe('https://cdn.example.com/a.png');
    expect(metaContent('/red.png?sig=QUERYSECRET')).toBe('/red.png');
    expect(metaContent('width=device-width, initial-scale=1')).toBe('width=device-width, initial-scale=1');
    expect(metaContent('What? Who?')).toBe('What? Who?');
  });
});

it('masks text to blocks of the same length and keeps its spaces', () => {
  expect(maskText('Jane Doe, $120.50')).toBe('████ ████ ███████');
  expect(maskText('Jane Doe, $120.50')).toHaveLength('Jane Doe, $120.50'.length);
  expect(maskText('  \n ')).toBe('  \n ');
  expect(isMasked('████ ███…')).toBe(true);
  expect(isMasked('Hi ████')).toBe(false);
  expect(isMasked('')).toBe(false);
});

describe('what a marked element keeps', () => {
  it('is what lays it out, held to values that say nothing else', () => {
    const kept: [string, string, string][] = [
      ['td', 'colspan', '2'],
      ['img', 'width', '40'],
      ['table', 'width', '100%'],
      ['input', 'type', 'checkbox'],
      ['input', 'type', 'hidden'],
      ['div', 'dir', 'rtl'],
      ['svg', 'viewBox', '0 0 20 20'],
      ['slot', 'name', 'header'],
      ['div', 'class', 'card card--open p-[2px] md:w-1/2'],
      ['div', 'style', 'width:40px;margin:0 auto'],
    ];
    for (const [tag, name, value] of kept) expect(keptUnderMark(tag, name, value), name).toBe(value);
    expect(keptUnderMark('div', 'hidden', 'Jane')).toBe('');
  });

  it('is nothing else: not a name, a text, an address, a value, a state, or an attribute nobody thought of', () => {
    const names = `id name for title alt value placeholder label href src srcset action data-user data-id aria-label
      aria-labelledby aria-valuetext aria-valuenow role lang is part exportparts itemid itemprop content datetime cite
      min max step pattern accept autocomplete checked selected disabled required tabindex accesskey contenteditable
      d points x y fill transform constructor __proto__ toString new-one`;
    for (const name of names.split(/\s+/)) expect(keptUnderMark('div', name, '1'), name).toBeNull();
    expect(keptUnderMark('input', 'type', 'jane')).toBeNull();
    expect(keptUnderMark('td', 'colspan', 'Jane')).toBeNull();
    expect(keptUnderMark('input', 'name', 'header')).toBeNull();
    expect(keptUnderMark('div', 'class', "bg-[url(/jane.png)] before:content-['Jane']")).toBeNull();
  });

  it('is an inline style’s sizes and places, and nothing a value can be written into', () => {
    expect(layoutStyle('width: 40px !important; display:flex; grid-template-columns: repeat(2, minmax(0, 1fr))')).toBe(
      'width:40px !important;display:flex;grid-template-columns:repeat(2, minmax(0, 1fr))',
    );
    const said = `--user: Jane; color: red; background: url(/jane.png); content: "Jane"; width: var(--jane); font-family: Jane;
      grid-area: jane; grid-template-columns: [jane] 1fr; transform: jane(1px); height: 1jane; animation-name: jane; width: #jane;
      grid-template-areas: "jane"; order: "Jane;width:2px"`;
    expect(layoutStyle(said)).not.toMatch(/jane|red|url|"/i);
    expect(layoutStyle('width:calc(100% - 2rem);top:-4px')).toBe('width:calc(100% - 2rem);top:-4px');
  });

  it('reads the same when it is taken down again, which is how the server checks it', () => {
    for (const style of ['width:1px!important; height: 2px', 'margin:0 auto;;color:red']) {
      const once = layoutStyle(style);
      expect(layoutStyle(once)).toBe(once);
    }
  });
});

describe('what an unmarked element keeps', () => {
  it('loses what is named like a secret, and a link’s one-time values, by name', () => {
    expect(openValue('data-auth-token', 'abc')).toBe('');
    expect(openValue('href', '/join?team=4&token=abc&code=99#top')).toBe('/join?team=4&token=&code=#top');
    expect(openValue('href', '/cb#access_token=abc&n=1')).toBe('/cb#access_token=&n=1');
    expect(openValue('href', '#/reset?token=abc&tab=1')).toBe('#/reset?token=&tab=1');
    expect(openValue('href', '/orders?tab=open#a')).toBe('/orders?tab=open#a');
    expect(openValue('src', '/a.png?sig=abc')).toBe('/a.png?sig=abc');
  });

  it('loses a field’s value, but not a button’s label', () => {
    const of = (attributes: Record<string, string>) => (name: string) => attributes[name];
    expect(valueLeftOut('input', of({}))).toBe(true);
    expect(valueLeftOut('input', of({ type: 'hidden' }))).toBe(true);
    expect(valueLeftOut('input', of({ type: 'Submit' }))).toBe(false);
    expect(valueLeftOut('input', of({ type: 'submit', name: 'csrf' }))).toBe(true);
    expect(valueLeftOut('option', of({}))).toBe(false);
  });
});

it('gives a page’s address with the names in its query and none of their values', () => {
  expect(publicPage('/orders')).toBe('/orders');
  expect(publicPage('/orders?customer=jane&tab=open')).toBe('/orders?customer=&tab=');
  expect(publicPage('/orders?new')).toBe('/orders?new');
  expect(publicPage('/#/orders?customer=jane')).toBe('/#/orders?customer=');
  expect(publicPage('/#/orders')).toBe('/#/orders');
  expect(publicPage('/a#access_token=abc')).toBe('/a#access_token=');
  expect(publicPage('/iframe.html?id=button--primary&viewMode=story&args=label:Jane')).toBe(
    '/iframe.html?id=button--primary&viewMode=story&args=',
  );
});

describe('an element’s markup', () => {
  it('is known as marked by its own tag alone', () => {
    expect(saysPrivate('<div class="a" data-canvas-masked="">x</div>')).toBe(true);
    expect(saysPrivate('<div class="a ph-no-capture">x</div>')).toBe(true);
    expect(saysPrivate('<div data-sl="mask">x</div>')).toBe(true);
    expect(saysPrivate('<div data-sl="record"><b data-private>x</b></div>')).toBe(false);
    expect(hasPrivateMark([{ name: 'data-private', value: 'x' }])).toBe(true);
  });

  it('is given to others as its tag and classes', () => {
    expect(openingTag('<a id="x" class="btn cta" href="/x">Buy</a>')).toBe('<a class="btn cta">');
    expect(openingTag('<p class="a" data-private>Jane</p>')).toBe('<p data-canvas-masked>');
    expect(openingTag('')).toBe('');
  });
});
