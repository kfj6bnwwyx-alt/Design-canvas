import type { KeyboardEvent } from 'react';
import type { UnplacedDoc } from '../model/unplacedDocs.ts';
import { DocIcon } from './icons.tsx';

interface Props {
  docs: UnplacedDoc[];
  onPlace: (slug: string) => void;
}

/** Enter and Space press the button: the outline's own keys (typing goes to the filter) must not take them. */
const keepKeys = (e: KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
};

/**
 * The project's documents that have no card, under the outline's list: a file Claude wrote, one added by hand or with
 * git, or one whose card was removed. Each can be placed on the board.
 */
export function UnplacedDocs({ docs, onPlace }: Props) {
  if (!docs.length) return null;
  return (
    <section className="outline-unplaced" aria-label="Documents not on the board">
      <h3>Not on the board</h3>
      <ul>
        {docs.map((d) => (
          <li key={d.slug} className="outline-row is-unplaced">
            <span className="outline-icon">
              <DocIcon />
            </span>
            <span className="outline-text">
              <span className="outline-label">{d.title}</span>
              <span className="outline-detail">{d.file}</span>
            </span>
            <button
              type="button"
              className="outline-place"
              onClick={() => onPlace(d.slug)}
              onKeyDown={keepKeys}
              aria-label={`Place ${d.title} on the board`}
            >
              Place
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
