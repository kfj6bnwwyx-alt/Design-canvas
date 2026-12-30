import { countText, countTitle, totalText, waitingText } from './similarText.ts';
import type { SimilarApi } from './useSimilar.ts';
import './Similar.css';

/** Outline everything like the selection, in every screen, and how many each has. */
export function SimilarSection({ similar }: { similar: SimilarApi }) {
  const waiting = waitingText(similar);
  return (
    <section className="similar">
      <label
        className="similar-toggle"
        title="Outline everything like this in every screen: the same tag, classes and structure"
      >
        <input
          type="checkbox"
          role="switch"
          aria-checked={similar.on}
          checked={similar.on}
          disabled={!similar.available}
          onChange={similar.toggle}
        />
        <span>Show similar</span>
        {similar.on && <span className="similar-total">{totalText(similar)}</span>}
      </label>
      {similar.on && (
        <ul className="similar-screens" aria-label="Similar elements in each screen">
          {similar.list.map((s) => (
            <li key={s.frameId} className={s.count ? '' : 'is-none'}>
              <span className="similar-name" title={s.name}>
                {s.name}
              </span>
              <span className="similar-count" title={countTitle(s)}>
                {countText(s)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {similar.takenOut > 0 && (
        <p className="similar-status">
          {similar.takenOut} taken out{' '}
          <button type="button" className="link-btn" onClick={() => similar.putBack()}>
            Put back
          </button>
        </p>
      )}
      {waiting && (
        <p className="similar-status" role="status">
          {waiting}
        </p>
      )}
    </section>
  );
}
