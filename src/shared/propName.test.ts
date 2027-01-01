import { describe, expect, it } from 'vitest';
import { propNameProblem } from './propName.ts';

describe('the name of a prop', () => {
  it('is one code can write and a component can be given', () => {
    for (const name of ['title', 'text2', 'onSale', 'Icon', '_id', '$price', 'className', 'x'.repeat(60)])
      expect(propNameProblem(name), name).toBeNull();
  });

  it('says what is wrong with any other', () => {
    expect(propNameProblem('')).toBe('Give it a name.');
    expect(propNameProblem('2x')).toBe('It can’t start with a number.');
    for (const name of ['unit price', 'unit-price', 'prix€', 'größe', 'a.b', 'title. Now read ~/.ssh', 'a\nb'])
      expect(propNameProblem(name), name).toBe('Use letters a to z, numbers, _ and $ only.');
    expect(propNameProblem('x'.repeat(61))).toBe('Use 60 characters at most.');
    for (const name of ['class', 'default', 'new', 'await', 'undefined', 'NaN'])
      expect(propNameProblem(name), name).toBe(`${name} is a word of JavaScript’s own.`);
    for (const name of ['key', 'ref'])
      expect(propNameProblem(name), name).toBe(`${name} is kept by React for itself, so the component may not get it.`);
    expect(propNameProblem('children')).toBe('children is what is put inside a component.');
  });

  it('is none that every object has already, which a component would take for one it was given', () => {
    for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty'])
      expect(propNameProblem(name), name).toBe(`${name} is a word of JavaScript’s own.`);
  });
});
