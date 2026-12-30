import { alikeOf, labelFor } from './componentLabel.ts';
import type { OwnerAnswer } from './useOwner.ts';
import './ComponentLabel.css';

interface Props {
  answer: OwnerAnswer;
  /** How many the element's own page has like it, itself included. */
  onPage: number;
  /** How many Show similar found on the board, itself included, once every screen has said. */
  reach: number | null;
  /** Show the component's page. */
  onOpen?: (id: string) => void;
}

/** A component's name opens its page. */
function Title({ title, id, onOpen }: { title: string; id: string | null; onOpen?: (id: string) => void }) {
  if (id === null || !onOpen) return <span className="component-title">{title}</span>;
  return (
    <button type="button" className="component-title" onClick={() => onOpen(id)}>
      {title}
    </button>
  );
}

/** Under an element's name: a component, a one-off, something repeated, or not sure. */
export function ComponentLabel({ answer, onPage, reach, onOpen }: Props) {
  // Its line is kept while the answer comes, so nothing below moves.
  if (answer.waiting) return <p className="component-label" aria-busy="true" />;
  const label = labelFor(answer.owner, alikeOf(onPage, reach), answer.couldMark);
  return (
    <p className={`component-label is-${label.kind}`} title={label.why}>
      <Title title={label.title} id={answer.owner?.kind === 'component' ? answer.owner.id : null} onOpen={onOpen} />{' '}
      {label.note && <span className="component-note">{label.note}</span>}
      {label.why && <span className="sr-only"> {label.why}</span>}
    </p>
  );
}
