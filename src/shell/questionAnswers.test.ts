import { describe, expect, it } from 'vitest';
import type { Question } from '../shared/question.ts';
import { isAnswered, noAnswers, pressed, typed } from './questionAnswers.ts';

const one: Question = { question: 'Which?', choices: [{ label: 'A' }, { label: 'B' }], several: false };
const many: Question = { ...one, question: 'Which ones?', several: true };

describe('answering a question', () => {
  it('has one answer where one is asked for: a choice or words, whichever came last', () => {
    let answers = pressed(one, noAnswers([one]), 0, 0);
    answers = pressed(one, answers, 0, 1);
    expect(answers).toEqual([{ picks: [1], text: '' }]);
    answers = typed(one, answers, 0, 'Neither');
    expect(answers).toEqual([{ picks: [], text: 'Neither' }]);
    expect(pressed(one, answers, 0, 0)).toEqual([{ picks: [0], text: '' }]);
  });

  it('has several where they’re asked for, in the order shown, with words beside them', () => {
    let answers = pressed(many, noAnswers([many]), 0, 1);
    answers = typed(many, pressed(many, answers, 0, 0), 0, 'and C');
    expect(answers).toEqual([{ picks: [0, 1], text: 'and C' }]);
    expect(pressed(many, answers, 0, 0)).toEqual([{ picks: [1], text: 'and C' }]);
  });

  it('is whole once each question has something said to it', () => {
    const answers = pressed(one, noAnswers([one, many]), 0, 0);
    expect(isAnswered(answers)).toBe(false);
    expect(isAnswered(typed(many, answers, 1, '  '))).toBe(false);
    expect(isAnswered(typed(many, answers, 1, 'C'))).toBe(true);
  });
});
