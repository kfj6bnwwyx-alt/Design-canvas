import { alikeOf, labelFor } from './componentLabel.ts';
import type { OwnerAnswer } from './useOwner.ts';
import './ComponentLabel.css';

interface Props {
  answer: OwnerAnswer;
  /** How many the element's own page has like it, itself included. */
  onPage: number;
  /** How many Show similar found on the board, itself included, once every screen has said. */
  reach: number | null;
}

/** Under an element's name: a component, a one-off, something repeated, or not sure. */
export function ComponentLabel({ answer, onPage, reach }: Props) {
  // Its line is kept while the answer comes, so nothing below moves.
  if (answer.waiting) return <p className="component-label" aria-busy="true" />;
  const label = labelFor(answer.owner, alikeOf(onPage, reach), answer.couldMark);
  return (
    <p className={`component-label is-${label.kind}`} title={label.why}>
      <span className="component-title">{label.title}</span>{' '}
      {label.note && <span className="component-note">{label.note}</span>}
      {label.why && <span className="sr-only"> {label.why}</span>}
    </p>
  );
}
