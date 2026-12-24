import { describe, expect, it } from 'vitest';
import { classLiterals, lineOf, placeOf, sameClasses, stringsOf } from './classLiterals.ts';

const names = (text: string) => classLiterals(text).map((l) => l.classes.map((c) => c.name).join(' '));
const tag = (text: string) => placeOf(text, classLiterals(text)[0]).tag;

describe('classLiterals', () => {
  it.each([
    ['HTML', '<div class="card p-4">'],
    ['single quotes', "<div id=a class='card p-4'>"],
    ['JSX', '<Card className="card p-4" />'],
    ['a string in braces', "<div className={'card p-4'}>"],
    ['double quotes in braces', '<div className={ "card p-4" }>'],
    ['a template with nothing in it', '<div className={`card p-4`}>'],
    ['lines of its own', '<div\n  class="\n    card\n    p-4\n  "\n>'],
    ['spaces round the sign', '<div class = "card p-4">'],
    ['Angular, beside a binding', '<div [class.on]="x" class="card p-4" [ngClass]="y">'],
    ['Vue, beside a binding', '<div :class="{ on: x }" class="card p-4">'],
  ])('finds %s', (_name, text) => {
    const [only, ...more] = classLiterals(text);
    expect(more).toEqual([]);
    expect(only.classes.map((c) => c.name)).toEqual(['card', 'p-4']);
    for (const { name, offset } of only.classes) expect(text.slice(offset, offset + name.length)).toBe(name);
    expect(/["'`]/.test(text[only.start - 1])).toBe(true);
    expect(text.startsWith(only.attribute, only.at)).toBe(true);
  });

  it.each([
    ['a template with a value', '<div className={`card $' + '{size} p-4`}>'],
    ['mustaches', '<div class="card {{ size }} p-4">'],
    ['Svelte', '<div class="card {size} p-4">'],
    ['ERB and EJS', '<div class="card <%= size %> p-4">'],
    ['Twig', '<div class="card {% if x %}p-4{% endif %}">'],
    ['PHP', '<div class="card <?= $size ?> p-4">'],
    ['a helper', "<div className={cn('card p-4', className)}>"],
    ['an expression', "<div className={on ? 'card' : 'p-4'}>"],
    ['strings joined', "<div className={'card ' + size}>"],
    ['an escape', "<div className={'card \\x70-4'}>"],
    ['a Vue binding', '<div :class="card">'],
    ['a Vue binding in full', '<div v-bind:class="card">'],
    ['an Angular class', '<div [class.p-4]="on">'],
    ['an Angular binding', '<div [class]="card" [ngClass]="card">'],
    ['Astro’s list', "<div class:list={['card', 'p-4']}>"],
    ['a Svelte class', '<div class:p-4={on} class:card>'],
    ['Pug', '.card.p-4'],
    ['another attribute', '<div data-class="card p-4" rootClassName="card p-4">'],
    ['an object', '{ className: "card p-4" }'],
  ])('finds none in %s', (_name, text) => expect(names(text)).toEqual([]));

  it('reads a class as the page has it, and says where it is in the text', () => {
    const text = '<div class="[&amp;>svg]:p-2 p-4">';
    expect(classLiterals(text)[0].classes).toEqual([
      { name: '[&>svg]:p-2', offset: 12 },
      { name: 'p-4', offset: text.indexOf('p-4') },
    ]);
  });

  it('goes through a large file of unclosed quotes quickly', () => {
    const started = process.cpuUsage().user;
    classLiterals('<a class={ "'.repeat(100_000));
    classLiterals("<a class='".repeat(100_000));
    expect(process.cpuUsage().user - started).toBeLessThan(5_000_000);
  });
});

describe('placeOf', () => {
  it.each([
    ['<div class="a">', 'div'],
    ['<b>x</b><p id="q" hidden class="a">', 'p'],
    ['<Card onClick={() => go("}", `>`)} className="a">', 'Card'],
    ['<Card icon={<Icon size={2} />} className="a">', 'Card'],
    ['<Card icon={<Icon className="a" />}>', 'Icon'],
    ['<motion.div {...rest} className="a">', 'motion.div'],
    ['<p title="a < b > c" class="a">', 'p'],
    ['<li *ngIf="a > b" (click)="go()" #x class="a">', 'li'],
  ])('%s is on %s', (text, name) => expect(tag(text)).toBe(name));

  it.each(['const className="a"', '<p>text class="a"', 'if (a < b) className="a"', 'x<Foo>(); className="a"'])(
    '%s is on none',
    (text) => expect(tag(text)).toBeNull(),
  );

  const commented = (text: string) => placeOf(text, classLiterals(text)[0]).commented;
  it('says what is in a comment', () => {
    expect(commented('<!-- <p class="a"> -->')).toBe(true);
    expect(commented('{/* <p className="a" /> */}')).toBe(true);
    expect(commented('x\n  // <p className="a" />')).toBe(true);
    expect(commented('<!-- x --><a href="//b.c">y</a>{/* z */}<p class="a">')).toBe(false);
  });
});

describe('stringsOf', () => {
  it('finds the same classes in any quoted string, in any order, once each', () => {
    const text = `cn('p-4 card', x); const a = "card  p-4"; <p class="card p-4"> 'card p-4 m-2' 'p-40 card'`;
    const starts = stringsOf(text, ['card', 'p-4'], 'p-4');
    expect(starts).toEqual([text.indexOf('p-4 card'), text.indexOf('card  p-4'), text.indexOf('card p-4">')]);
    expect(starts).toContain(classLiterals(text)[0].start);
  });
});

it('compares lists whatever their order', () => {
  expect(sameClasses(['a', 'b'], ['b', 'a', 'a'])).toBe(true);
  expect(sameClasses(['a'], ['a', 'b'])).toBe(false);
});

it('counts lines whatever they end with', () => {
  expect(lineOf('a\r\nb\rc\nd', 7)).toBe(4);
  expect(lineOf('a', 0)).toBe(1);
});
