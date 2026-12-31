import { expect, it } from 'vitest';
import { isFaceRules, MAX_SNAPSHOT_FACES } from '../shared/snapshots.ts';
import type { FaceDescriptor } from './fontFaces.ts';
import { type SpareFace, spareFaces } from './spareFaces.ts';

const face = (family: string, weight: string, room = 0, range = ''): SpareFace => {
  const described = `font-family:"${family}";font-weight:${weight};${range && `unicode-range:${range};`}`;
  const file = `data:font/woff2;base64,${'A'.repeat(room)}`;
  return {
    family: `"${family}"`,
    weight,
    style: '',
    range,
    text: `@font-face{${described}src:url("${file}")}`,
  };
};
const used = (family: string, weight: string): FaceDescriptor => ({ family, weight, style: '', range: 'U+0-FF' });

it('writes every face there is room for, families in use first', () => {
  const got = spareFaces([face('Other', '400'), face('Inter', '700')], [used('Inter', '400')]);
  expect(got.split('\n')).toEqual([face('Inter', '700').text, face('Other', '400').text]);
  expect(spareFaces([], [])).toBe('');
});

it('has a rule that can’t load for one there is no room for, so that a use of it is seen to be without it', () => {
  const got = spareFaces([face('Inter', '700', 83_000), face('Inter', '900', 100)], [used('Inter', '400')]);
  expect(got.split('\n')).toEqual([
    '@font-face{font-family:"Inter";font-weight:700;src:url("data:,")}',
    face('Inter', '900', 100).text,
  ]);
  expect(isFaceRules(got)).toBe(true);
});

it('keeps room for those, however many there are', () => {
  const many = Array.from({ length: 200 }, (_, i) => face(`Font ${i}`, '400', 2_000));
  const got = spareFaces(many, []);
  expect(got.length).toBeLessThanOrEqual(MAX_SNAPSHOT_FACES);
  for (let i = 0; i < 200; i += 1) expect(got).toContain(`"Font ${i}"`);
});

it('leaves the characters another file of the same weight has to that file', () => {
  const greek = face('Inter', '400', 30_000, 'U+370-3FF');
  const thai = face('Inter', '400', 30_000, 'U+E00-E7F');
  const lao = face('Inter', '400', 30_000, 'U+E80-EFF');
  expect(spareFaces([greek, thai, lao], [used('Inter', '400')]).split('\n')).toEqual([
    '@font-face{font-family:"Inter";font-weight:400;unicode-range:U+E00-E7F,U+E80-EFF;src:url("data:,")}',
    greek.text,
  ]);
  // Nothing of that weight is there: whatever is written in it is without it.
  expect(spareFaces([face('Inter', '700', 90_000, 'U+370-3FF')], [used('Inter', '400')])).not.toContain(
    'unicode-range',
  );
});

it('never writes what is no rule of a font', () => {
  const odd = { ...face('</style><b>', '400'), text: '@font-face{font-family:"</style>"}' };
  expect(spareFaces([odd, face('Inter', '700')], [])).toBe(face('Inter', '700').text);
});
