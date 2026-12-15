import { describe, expect, it } from 'vitest';
import { assignments } from './sassSource.ts';

describe('assignments', () => {
  it('reads statements in the order written, flags dropped', () => {
    expect(assignments('$a: 1rem !default;\n  $b : $a * 2;\n.x { $c: 3 }\n')).toEqual([
      { name: 'a', value: '1rem' },
      { name: 'b', value: '$a * 2' },
    ]);
  });

  it('keeps a value that runs over several lines whole, and drops comments in it', () => {
    const sass = '$m: (\n  a: 1, // one\n  /* two */ b: 2\n);\n$n: 1;';
    expect(assignments(sass)).toEqual([
      { name: 'm', value: '( a: 1, b: 2 )' },
      { name: 'n', value: '1' },
    ]);
  });

  it('keeps a // in a url, and ignores commented-out statements', () => {
    expect(assignments('// $a: 1;\n$u: url(http://x.test/a.png);')).toEqual([
      { name: 'u', value: 'url(http://x.test/a.png)' },
    ]);
  });

  it('puts what @use configures last, and does not read it twice', () => {
    const sass = '@use "bootstrap" with (\n  $a: 1rem,\n  $b: (x: 1, y: 2)\n);\n$a: 2rem;';
    expect(assignments(sass)).toEqual([
      { name: 'a', value: '2rem' },
      { name: 'a', value: '1rem' },
      { name: 'b', value: '(x: 1, y: 2)' },
    ]);
  });

  it('reads the indented syntax', () => {
    expect(assignments('$a: 1rem\n$b: 2rem')).toEqual([
      { name: 'a', value: '1rem' },
      { name: 'b', value: '2rem' },
    ]);
  });
});
