import type { ElementSnapshot } from '../shared/protocol.ts';
import { alikeOf, labelFor } from './componentLabel.ts';
import { useOwner } from './useOwner.ts';
import './ComponentLabel.css';

interface Props {
  frameId: string;
  el: ElementSnapshot;
  /** How many Show similar found on the board, itself included, once every screen has said. */
  reach: number | null;
}

/** Under an element's name: a component, a one-off, something repeated, or not sure. */
export function ComponentLabel({ frameId, el, reach }: Props) {
  const { waiting, owner } = useOwner(frameId, el);
  const label = labelFor(owner, alikeOf(el.similar, reach));
  // Its line is kept while the answer comes, so nothing below moves.
  if (!label) return waiting ? <p className="component-label" aria-busy="true" /> : null;
  return (
    <p className={`component-label is-${label.kind}`} title={label.why}>
      <span className="component-title">{label.title}</span>
      {label.note && <span className="component-note">{label.note}</span>}
    </p>
  );
}
