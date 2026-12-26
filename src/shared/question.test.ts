import { describe, expect, it } from 'vitest';
import { parseClaudeState } from './claude.ts';
import { answersInWords, askedQuestions, MAX_ANSWER, parseQuestions } from './question.ts';

const ask = (over: object = {}) => ({
  question: 'Which layout?',
  header: 'Layout',
  options: [{ label: 'Grid', description: 'Three across' }, { label: 'List' }],
  multiSelect: false,
  ...over,
});

describe('askedQuestions', () => {
  it('reads what the tool was given', () => {
    expect(askedQuestions({ questions: [ask()] })).toEqual([
      {
        question: 'Which layout?',
        header: 'Layout',
        choices: [{ label: 'Grid', description: 'Three across' }, { label: 'List' }],
        several: false,
      },
    ]);
  });

  it.each([
    ['nothing', []],
    ['more than four', [1, 2, 3, 4, 5].map((n) => ask({ question: `Q${n}` }))],
    ['two alike', [ask(), ask()]],
    ['no words', [ask({ question: ' ' })]],
    ['no choices', [ask({ options: [] })]],
    ['too many choices', [ask({ options: Array.from({ length: 11 }, (_, i) => ({ label: `${i}` })) })]],
    ['two choices alike', [ask({ options: [{ label: 'A' }, { label: 'A' }] })]],
    ['a choice that is no choice', [ask({ options: [{ label: 'A' }, 'B'] })]],
    ['words nobody would read', [ask({ question: 'x'.repeat(2001) })]],
    ['one bad among good', [ask(), { question: 'Another?' }]],
  ])('is nothing for %s', (_, questions) => {
    expect(askedQuestions({ questions })).toBeNull();
  });
});

describe('answersInWords', () => {
  const one = askedQuestions({ questions: [ask()] }) ?? [];
  const many = askedQuestions({ questions: [ask({ multiSelect: true })] }) ?? [];

  it('is the choices’ own labels, and what was typed', () => {
    expect(answersInWords(one, [{ picks: [1], text: '' }])).toEqual(['List']);
    expect(answersInWords(one, [{ picks: [], text: ' Something else ' }])).toEqual(['Something else']);
    expect(answersInWords(many, [{ picks: [0, 1], text: 'and a map' }])).toEqual(['Grid, List, and a map']);
  });

  it.each([
    ['no answer', [{ picks: [], text: ' ' }]],
    ['two where one is asked for', [{ picks: [0, 1], text: '' }]],
    ['a choice and words where one is asked for', [{ picks: [0], text: 'x' }]],
    ['a choice that isn’t there', [{ picks: [2], text: '' }]],
    ['a place that is no number', [{ picks: ['0'], text: '' }]],
    ['too much', [{ picks: [], text: 'x'.repeat(MAX_ANSWER + 1) }]],
    ['too few', []],
    [
      'too many',
      [
        { picks: [0], text: '' },
        { picks: [0], text: '' },
      ],
    ],
    ['something else', 'Grid'],
  ])('is nothing for %s', (_, answers) => {
    expect(answersInWords(one, answers)).toBeNull();
  });
});

describe('a question as the page is told it', () => {
  const questions = askedQuestions({ questions: [ask()] });
  const approval = { id: 'a1', turn: 'r1', tool: 'AskUserQuestion', detail: '{}', questions };

  it('comes through whole, or not at all: never as something to allow', () => {
    expect(parseQuestions(questions)).toEqual(questions);
    expect(parseClaudeState({ approvals: [approval] }).approvals).toEqual([approval]);
    expect(parseClaudeState({ approvals: [{ ...approval, questions: [{}] }] }).approvals).toEqual([]);
  });
});
