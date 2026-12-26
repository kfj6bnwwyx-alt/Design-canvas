import { type KeyboardEvent, type SyntheticEvent, useState } from 'react';
import type { Approval } from '../shared/claude.ts';
import { MAX_ANSWER, type Question, type QuestionAnswer } from '../shared/question.ts';
import { clip } from '../shared/text.ts';
import { isAnswered, noAnswers, pressed, typed } from './questionAnswers.ts';
import { isSendKey } from './sendKey.ts';

interface Props {
  approval: Approval;
  questions: Question[];
  /** The request it's for, as the person knows it. */
  asked: string | null;
  name: string;
  onAnswer: (id: string, answers: QuestionAnswer[]) => void;
  /** They'd rather not say: the run goes on by itself. */
  onSkip: (id: string) => void;
}

/** More than this of a request is cut, with the rest in the title. */
const ASKED_FOR = 100;

/** An answer is the person's alone: only what they did themselves counts, never a click some script made. */
const byPerson = (use: () => void) => (e: SyntheticEvent) => {
  if (e.nativeEvent.isTrusted) use();
};

function QuestionFields(p: {
  question: Question;
  answer: QuestionAnswer;
  onPress: (choice: number) => void;
  onType: (text: string) => void;
  onKeyDown: (e: KeyboardEvent) => void;
}) {
  const { question, answer } = p;
  return (
    <fieldset className="claude-question">
      <legend>
        {question.header && <span className="claude-about">{question.header}</span>}
        {question.question}
      </legend>
      {question.several && <p className="claude-approval-scope">Choose as many as you like.</p>}
      {question.choices.map(({ label, description }, i) => (
        <button
          key={label}
          type="button"
          className="claude-choice"
          aria-pressed={answer.picks.includes(i)}
          onClick={byPerson(() => p.onPress(i))}
        >
          {label}
          {description && <span>{description}</span>}
        </button>
      ))}
      <textarea
        rows={1}
        maxLength={MAX_ANSWER}
        aria-label={`Your own answer: ${clip(question.question, ASKED_FOR)}`}
        placeholder={question.several ? 'Add something of your own' : 'Or say something else'}
        value={answer.text}
        onChange={(e) => p.onType(e.target.value)}
        onKeyDown={p.onKeyDown}
      />
    </fieldset>
  );
}

/** What Claude asks in the middle of a run, which waits for it: choices to press, or words of the person's own. */
export function QuestionCard({ approval, questions, asked, name, onAnswer, onSkip }: Props) {
  const [answers, setAnswers] = useState(() => noAnswers(questions));
  const ready = isAnswered(answers);
  const send = byPerson(() => {
    if (ready) onAnswer(approval.id, answers);
  });
  const onKeyDown = (e: KeyboardEvent) => {
    if (!isSendKey(e)) return;
    e.preventDefault();
    send(e);
  };
  return (
    <section className="claude-approval claude-asks" aria-label={`${name} asks`}>
      {asked && (
        <span className="claude-about" title={asked}>
          {`For: ${clip(asked, ASKED_FOR)}`}
        </span>
      )}
      <p role="alert">{`${name} has a question, and waits for your answer`}</p>
      {questions.map((q, i) => (
        <QuestionFields
          key={q.question}
          question={q}
          answer={answers[i]}
          onPress={(choice) => setAnswers((now) => pressed(q, now, i, choice))}
          onType={(text) => setAnswers((now) => typed(q, now, i, text))}
          onKeyDown={onKeyDown}
        />
      ))}
      <div className="claude-approval-actions">
        <button
          type="button"
          title={`${name} makes the choice and says what it was`}
          onClick={byPerson(() => onSkip(approval.id))}
        >
          Skip
        </button>
        <button type="button" className="claude-allow" disabled={!ready} onClick={send}>
          Answer
        </button>
      </div>
    </section>
  );
}
