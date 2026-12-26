import { isObject } from './guards.ts';

// What Claude asks the person mid-run, with Claude Code's own `AskUserQuestion` tool: up to four questions, each with a
// few choices. It's read as untrusted wherever it comes in, and an answer names choices by their place, so what goes
// back to the run is the run's own words for them or what the person typed.

export interface QuestionChoice {
  label: string;
  /** What choosing it means, when said. */
  description?: string;
}

export interface Question {
  question: string;
  /** A word or two on what it's about, when said. */
  header?: string;
  choices: QuestionChoice[];
  /** Whether several may be chosen. */
  several: boolean;
}

/** One question's answer: the choices picked, by place, and what was typed. */
export interface QuestionAnswer {
  picks: number[];
  text: string;
}

const MAX_QUESTIONS = 4;
const MAX_CHOICES = 10;
const MAX_WORDS = 2000;
const MAX_HEADER = 60;
export const MAX_ANSWER = 4000;

const isText = (v: unknown): v is string => typeof v === 'string';
const isWords = (v: unknown, max = MAX_WORDS): v is string => isText(v) && !!v.trim() && v.length <= max;

function parseChoice(v: unknown): QuestionChoice | null {
  if (!isObject(v) || !isWords(v.label)) return null;
  return { label: v.label, ...(isWords(v.description) && { description: v.description }) };
}

/** All of them, or null when any isn't one. */
const whole = <T>(list: (T | null)[]): T[] | null => (list.includes(null) ? null : (list as T[]));

const noTwoAlike = (words: string[]) => new Set(words).size === words.length;

function parseQuestion(v: unknown, choicesKey: string, severalKey: string): Question | null {
  if (!isObject(v) || !isWords(v.question)) return null;
  const listed = v[choicesKey];
  if (!Array.isArray(listed) || !listed.length || listed.length > MAX_CHOICES) return null;
  const choices = whole(listed.map(parseChoice));
  if (!choices || !noTwoAlike(choices.map((c) => c.label))) return null;
  return {
    question: v.question,
    ...(isWords(v.header, MAX_HEADER) && { header: v.header }),
    choices,
    several: v[severalKey] === true,
  };
}

function parseList(v: unknown, choicesKey: string, severalKey: string): Question[] | null {
  if (!Array.isArray(v) || !v.length || v.length > MAX_QUESTIONS) return null;
  const questions = whole(v.map((q) => parseQuestion(q, choicesKey, severalKey)));
  // Answers go back by the question's own words, so two alike couldn't be told apart.
  return questions && noTwoAlike(questions.map((q) => q.question)) ? questions : null;
}

/** The questions in the tool's input, or null when there's none to show, or any that can't be shown whole. */
export const askedQuestions = (input: Record<string, unknown>): Question[] | null =>
  parseList(input.questions, 'options', 'multiSelect');

/** The same, as the canvas's server tells its page. */
export const parseQuestions = (v: unknown): Question[] | null => parseList(v, 'choices', 'several');

const isPlace = (v: unknown, of: number): v is number =>
  Number.isInteger(v) && (v as number) >= 0 && (v as number) < of;

/** What was picked, and typed, for one question, in words; null when that's no answer to it. */
function answerTo(question: Question, v: unknown): string | null {
  if (!isObject(v) || !Array.isArray(v.picks) || !isText(v.text) || v.text.length > MAX_ANSWER) return null;
  const picks = [...new Set(v.picks)];
  if (!picks.every((p) => isPlace(p, question.choices.length))) return null;
  const typed = v.text.trim();
  const said = [...picks.map((p) => question.choices[p].label), ...(typed ? [typed] : [])];
  if (!said.length || (!question.several && said.length > 1)) return null;
  return said.join(', ');
}

/** The answers in words, one for each question in order, from untrusted JSON; null unless every one is answered. */
export function answersInWords(questions: Question[], v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length !== questions.length) return null;
  return whole(questions.map((q, i) => answerTo(q, v[i])));
}
