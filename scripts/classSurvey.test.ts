import { expect, it } from 'vitest';
import { type SurveyFile, surveyOf } from './classSurvey.ts';

const file = (ext: string, text: string, own = true): SurveyFile => ({ ext, text, own });

it('counts the lists written once, more than once, and not written out', () => {
  const { total, byExtension } = surveyOf([
    file('tsx', '<p className="a b" /><p className={cn("x", y)} /><p className={on ? "a" : "c"} /><p className="" />'),
    file('tsx', "<p className='b a' /><p className={`c d`} /><p className={`c $" + '{d}`} /><p className="e f" />'),
    file('vue', '<p :class="x" class="g h {{ i }}"><p class="j">'),
    file('html', '<p class="j k">', false),
    file('md', "'f e'", false),
  ]);
  expect(total).toEqual({
    files: 3,
    static: 5,
    unique: 3,
    duplicated: 2,
    // `e f` is in another string too.
    certain: 2,
    byText: 0,
    given: 0,
    givenCertain: 0,
    dynamic: { helper: 1, expression: 2, templated: 1, bound: 1 },
  });
  expect(Object.keys(byExtension)).toEqual(['tsx', 'vue']);
  expect(byExtension.vue).toMatchObject({ files: 1, static: 1, unique: 1, certain: 1 });
});

it('is certain of none in a comment, or on no tag', () => {
  const { total } = surveyOf([file('tsx', '{/* <p className="a" /> */} const className="b"')]);
  expect(total).toMatchObject({ static: 2, unique: 2, certain: 0 });
});

it('counts the lists told by the text after the tag, and what is always given to a helper', () => {
  const { total } = surveyOf([
    file('html', '<p class="a p-4">Pick the plan that suits you</p><p class="a p-4">Read more</p>'),
    file('tsx', "cn('b m-2', on && 'm-3'); cn('c gap-2', x); cn('c gap-2'); cn('d', x)"),
  ]);
  // `d` is nothing the panel changes, and `c gap-2` is given twice.
  expect(total).toMatchObject({ static: 2, certain: 0, byText: 1, given: 3, givenCertain: 1 });
});
