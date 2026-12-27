import type { Question, QuestionAnswer } from '../shared/question.ts';

/** Nothing picked or typed yet, for each question. */
export const noAnswers = (questions: Question[]): QuestionAnswer[] => questions.map(() => ({ picks: [], text: '' }));

const change = (answers: QuestionAnswer[], at: number, to: QuestionAnswer) =>
  answers.map((a, i) => (i === at ? to : a));

/** A choice pressed: picked, or let go of. Where one answer is all there's room for, it takes the place of any other. */
export function pressed(question: Question, answers: QuestionAnswer[], at: number, choice: number): QuestionAnswer[] {
  const { picks, text } = answers[at];
  if (picks.includes(choice)) return change(answers, at, { picks: picks.filter((p) => p !== choice), text });
  const next = question.several
    ? { picks: [...picks, choice].sort((a, b) => a - b), text }
    : { picks: [choice], text: '' };
  return change(answers, at, next);
}

/** Something typed, which takes the place of a choice where one answer is all there's room for. */
export function typed(question: Question, answers: QuestionAnswer[], at: number, text: string): QuestionAnswer[] {
  const { picks } = answers[at];
  return change(answers, at, { picks: question.several || !text.trim() ? picks : [], text });
}

/** Whether each question has an answer. */
export const isAnswered = (answers: QuestionAnswer[]): boolean =>
  answers.every(({ picks, text }) => picks.length > 0 || !!text.trim());
