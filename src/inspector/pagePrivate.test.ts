// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { leaveOut, leavingOut, markedPrivate, maskText, underPrivate, wordsAttribute } from './pagePrivate.ts';

const html = (markup: string) => {
  document.body.innerHTML = markup;
  return document.body.firstElementChild as Element;
};

describe('what is marked private', () => {
  it.each([
    '<div data-canvas-private>',
    '<div data-private>',
    '<div data-sl="mask">',
    '<div class="ph-no-capture">',
    '<div class="a fs-mask b">',
    '<div class="fs-exclude">',
    '<div data-hj-suppress>',
    '<div class="sentry-mask">',
    '<div class="sentry-block">',
    '<div data-rrweb-ignore>',
    '<div class="rr-block">',
  ])('takes %s', (open) => {
    expect(markedPrivate(html(`${open}x</div>`))).toBe(true);
  });

  it('leaves out an ordinary element and a data-sl that is not a mask', () => {
    expect(markedPrivate(html('<div class="mask" data-sl="record">x</div>'))).toBe(false);
  });

  it('takes what is under a mark, a shadow root of it included', () => {
    const host = html('<div data-canvas-private><p><b id="b">x</b></p><my-box></my-box></div>');
    expect(underPrivate(host.querySelector('b') as Element)).toBe(true);
    const root = (host.querySelector('my-box') as Element).attachShadow({ mode: 'open' });
    root.innerHTML = '<i>y</i>';
    expect(underPrivate(root.querySelector('i') as Element)).toBe(true);
    expect(underPrivate(html('<p>x</p>'))).toBe(false);
  });
});

it('masks text to blocks of the same length and keeps its spaces', () => {
  expect(maskText('Jane Doe, $120.50')).toBe('████ ████ ███████');
  expect(maskText('Jane Doe, $120.50')).toHaveLength('Jane Doe, $120.50'.length);
  expect(maskText('  \n ')).toBe('  \n ');
});

it('knows the attributes that hold words', () => {
  expect(['title', 'ALT', 'aria-label', 'value', 'placeholder'].every(wordsAttribute)).toBe(true);
  expect(wordsAttribute('class')).toBe(false);
});

describe('what the project leaves out', () => {
  afterEach(() => void leaveOut([]));

  it('takes what its selectors match as marked, until it is given others', () => {
    const el = html('<div class="card"><p class="name">Jane</p><i id="x">x</i></div>');
    const name = el.querySelector('.name') as Element;
    expect(markedPrivate(name)).toBe(false);
    expect(leaveOut(['.card > .name', '#nowhere'])).toBe(true);
    expect(markedPrivate(name)).toBe(true);
    expect(underPrivate(el.querySelector('#x') as Element)).toBe(false);
    expect(leaveOut(['.card > .name', '#nowhere'])).toBe(false);
    expect(leaveOut([])).toBe(true);
    expect(markedPrivate(name)).toBe(false);
  });

  it('never says it leaves out a selector the browser refuses, and goes on with the others', () => {
    leaveOut(['..bad', '.name']);
    expect(leavingOut()).toEqual(['.name']);
    expect(markedPrivate(html('<p class="name">Jane</p>'))).toBe(true);
  });
});
