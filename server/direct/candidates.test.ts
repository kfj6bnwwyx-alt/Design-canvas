import { describe, expect, it } from 'vitest';
import { choose, SourceLists, wantedOf } from './candidates.ts';

const element = { classes: 'card p-4 mt-2', html: '<div class="card p-4 mt-2">', text: '' };
const wanted = (more: Partial<typeof element> = {}, from = ['p-4']) => wantedOf({ ...element, ...more }, from);
const look = (text: string, want = wanted()) => {
  const lists = new SourceLists(text);
  return choose(
    lists.candidates(want).map((candidate) => ({ file: null, lists, candidate })),
    want,
  );
};
/** What was chosen, in short: the kind of the one place and its first class, or why there is none. */
const chosen = (text: string, want = wanted()) => {
  const { sole, count, conditional } = look(text, want);
  if (conditional) return 'conditional';
  return sole ? `${sole.candidate.kind} ${sole.candidate.classes?.[0].name ?? ''}`.trim() : count;
};

describe('a string given to a helper', () => {
  it.each(['cn', 'clsx', 'cx', 'classNames', 'classnames', 'twMerge', 'twJoin', 'cva'])('of %s is a place', (name) => {
    expect(chosen(`const x = ${name}('p-4 card', className);`)).toBe('helper p-4');
    expect(chosen(`const x = ${name}(\`p-4 card\`)`)).toBe('helper p-4');
  });

  it.each([
    ['after another argument', "cn('rounded-lg', 'p-4')", 'helper p-4'],
    ['among comments', "cn(\n  // what it's like\n  'p-4 card', // and\n  /* more */ x,\n)", 'helper p-4'],
    ['of a helper in a helper', "twMerge(clsx('p-4', x), y)", 'helper p-4'],
    ['on the element’s tag', "<div className={cn('p-4', x)}>", 'helper p-4'],
    ['on a component', "<Card className={cn('p-4', x)}>", 'helper p-4'],
    ['on a bound attribute', `<div :class="cn('p-4', x)">`, 'helper p-4'],
    ['on another tag', "<span className={cn('p-4', x)}>", 0],
    ['with a class the element has not', "cn('p-4 flex', x)", 0],
    ['twice', "cn('p-4', 'p-4 card')", 2],
    ['beside a plain string', "cn('p-4'); const x = 'card p-4'", 2],
    ['beside a component given it', 'cn(\'p-4\'); <Card className="p-4">', 2],
    ['beside another tag with it', 'cn(\'p-4\'); <span className="p-4">', 'helper p-4'],
    ['beside a string with a value in it', "cn('p-4'); `p-4 $" + "{x ? 'a' : `b`} card`", 2],
    ['beside a string a value is part of', "cn('p-4'); `p-4$" + '{x} card`', 'helper p-4'],
    ['beside one that may have been merged', "cn('p-4'); cn('p-4 mt-6', x)", 2],
  ])('%s', (_name, text, is) => expect(chosen(text)).toBe(is));

  it.each([
    ['one that may have been merged', "cn('p-4 mt-6', x)"],
    ['a template with a value', 'cn(`p-4 $' + '{x}`)'],
    ['an escape', "cn('p-4 \\u0063ard', 'p-4\\n')"],
    ['a list', "cn(['p-4', x])"],
    ['a name that is no helper', "styles.cn('p-4')"],
    ['a tagged template', 'tw`p-4 card`'],
    ['a call that does not end', "cn('p-4', x"],
    ['a string of no call', "const x = 'p-4';"],
  ])('is not written to: %s', (_name, text) => {
    expect(look(text).sole?.candidate.kind ?? 'none').not.toBe('helper');
  });
});

describe('a class given by a condition', () => {
  it.each([
    ['&&', "cn('card', on && 'p-4')"],
    ['a ternary', "cn(on ? 'p-4' : 'p-6')"],
    ['an object’s key', "cn({ 'p-4': on })"],
    ['a call on a condition', "on ? cn('p-4') : null"],
    ['a helper in a condition', "cn(on && clsx('p-4'))"],
    ['a variant', "cva('card', { variants: { size: { sm: 'p-4' } } })"],
    ['tv', "tv({ base: 'p-4' })"],
    ['Vue', `<div :class="{ 'p-4': on }">`],
    ['Vue’s list', `<div v-bind:class="[on ? 'p-4' : '']">`],
    ['Astro', "<div class:list={['p-4', { x }]}>"],
    ['Svelte', '<div class:p-4={on}>'],
    ['Angular', '<div [class.p-4]="on">'],
  ])('is no place, nor is any other: %s', (_name, text) => {
    expect(chosen(text)).toBe('conditional');
    expect(chosen(`cn('p-4 card'); ${text}`)).toBe('conditional');
    expect(chosen(`<div class="card p-4 mt-2">; ${text}`)).toBe('conditional');
  });

  it('is seen with no quotes', () => {
    const rounded = wanted({ classes: 'card rounded' }, ['rounded']);
    expect(chosen("cn('rounded'); cn({ rounded: on })", rounded)).toBe('conditional');
    expect(chosen("cn('rounded'); cn('card', { rounded })", rounded)).toBe('conditional');
    expect(chosen("cn('rounded'); cn({ x: 'not rounded, no' })", rounded)).toBe('helper rounded');
  });

  it.each([
    ['a call that always gives what the element has not', "cn('btn flex', on && 'p-4')"],
    ['a call on another tag', "<span className={cn('card', on && 'p-4')}>"],
    ['a condition for another class', "cn('card', on && 'mt-2')"],
    ['a string with what the element has not', "cn(on && 'p-4 flex')"],
    ['a binding on another tag', '<span class:p-4={on}>'],
  ])('does not matter in %s', (_name, text) => expect(chosen(`cn('p-4 card'); ${text}`)).toBe('helper p-4'));
});

describe('an attribute with all the element’s classes', () => {
  const list = '<div class="p-4 card mt-2">';
  it.each([
    ['alone', list, 'list p-4'],
    ['beside strings with some of them', `${list} const x = 'p-4'; <Card className="p-4 card">`, 'list p-4'],
    ['beside a helper given one', `${list} cn('p-4')`, 2],
    ['twice', list + list, 2],
    ['beside a string with them all', `${list} 'card p-4 mt-2'`, 2],
  ])('%s', (_name, text, is) => expect(chosen(text)).toBe(is));

  it('is a helper’s string too, when it is one', () => {
    expect(chosen("cn('p-4 card mt-2', x)")).toBe('helper p-4');
  });
});

describe('the text of the element', () => {
  const text = 'Pick the plan that suits you';
  const at = (inside: string, open = '<div class="p-4 card mt-2">') => `${open}${inside}</div>`;
  const other = at('Something else is said here');
  const with_ = (source: string, own = text) => {
    const found = look(source, wanted({ text: own }));
    return found.sole ? source.slice(found.sole.candidate.start).split(/[>)]/)[1].trim().slice(0, 4) : found.count;
  };

  it.each([
    ['one place', other + at(`\n  Pick the plan\n  that suits you\n`)],
    ['one place, with more tags after it', other + at('Pick the plan <b>that</b> suits you')],
    ['a helper’s', other + at(text, "<div id='a' className={cn('p-4 card', x)} onClick={() => a > b}>")],
  ])('tells %s from the others', (_name, source) => {
    const found = look(source, wanted({ text }));
    expect(found.count).toBe(2);
    expect(found.sole?.candidate.start).toBeGreaterThan(other.length);
  });

  it('is read with its entities, and as far as an edit keeps it', () => {
    expect(with_(other + at('Fish &amp; chips &#8212; today&nbsp;only'), 'Fish & chips — today only')).toBe('Fish');
    const long = 'word '.repeat(40).trim();
    expect(with_(other + at(long), `${long.slice(0, 119)}…`)).toBe('word');
  });

  it.each([
    ['in two of them', at(text) + at(text), text],
    ['in none', other + other, text],
    ['not first in it', other + at(`<b>New</b> ${text}`), text],
    ['only the start of what is there', other + at(`${text} and more`), text],
    ['more than what is all there', other + at('Pick the plan'), text],
    ['a label', other + at('Read more'), 'Read more'],
    ['one long word', other + at('Internationalisation'), 'Internationalisation'],
    ['with a value in it', other + at('Pick the plan that {suits} you'), text],
    ['a template’s own', other + at('{{ plan.title }} is best'), '{{ plan.title }} is best'],
    ['maybe in another, for an entity not known', at('Pick the plan that suits you&zwnj;') + at(text), text],
    ['of a tag that holds nothing', `${other}<div class="p-4 card mt-2" />${text}</div>`, text],
  ])('tells nothing when it is %s', (_name, source, own) => expect(with_(source, own)).toBe(2));

  it('does not make a place of a string that is none', () => {
    expect(chosen(`const x = 'p-4'; cn('p-4'); ${at(text, '<Box className="p-4 card">')}`, wanted({ text }))).toBe(
      'part',
    );
  });

  it('does not outweigh a condition', () => {
    expect(chosen(`${other}${at(text)} cn(on && 'p-4')`, wanted({ text }))).toBe('conditional');
  });
});

it.each([
  ['calls', "cn('p-4 card', on && 'mt-2'); <p class=\"p-4 {{ x }}\"> cn({ 'p-4': x }); "],
  ['calls that do not end', "cn('p-4', "],
  ['bindings that do not end', '<p class:list={ p-4 "'],
])('goes through a large file of %s quickly', (_name, piece) => {
  const started = process.cpuUsage().user;
  new SourceLists(piece.repeat(5000)).candidates(wanted());
  expect(process.cpuUsage().user - started).toBeLessThan(4_000_000);
});

it('takes no blocks for the words of an element that has something private in it', () => {
  expect(wanted({ text: '████ ███████ here' }).phrase).toBeNull();
  expect(wanted({ text: 'Welcome back again' }).phrase).toBe('Welcome back again');
});
