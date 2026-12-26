import { CloseIcon } from './icons.tsx';
import { elementLabel, shownText, tagOf } from './names.ts';
import type { SimilarLetGoApi } from './useSimilarLetGo.ts';
import './Similar.css';

const SAID = {
  none: 'It isn’t on the page now.',
  silent: 'The page didn’t answer. Try again.',
};

/** Why Show similar went off, and the way to pick its element again. */
export function SimilarLetGo({ api }: { api: SimilarLetGoApi }) {
  const { letGo } = api;
  if (!letGo) return null;
  const { looked, name } = letGo;
  return (
    <section className="similar-let-go" aria-label="Show similar turned off">
      <div className="similar-let-go-said">
        <p role="status">Show similar is off: “{name}”, the element it followed, is no longer on the page.</p>
        <button type="button" className="icon" onClick={api.dismiss} title="Dismiss" aria-label="Dismiss">
          <CloseIcon />
        </button>
      </div>
      {looked?.state === 'choose' ? (
        <ul aria-label="Likely matches">
          {looked.matches.map((el) => (
            <li key={el.id}>
              <button type="button" title={el.selector} onClick={() => api.pick(el)}>
                {elementLabel(shownText(el), tagOf(el.html), el.classes)}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <>
          {looked && <p role="status">{SAID[looked.state]}</p>}
          <button type="button" className="link-btn" onClick={api.again}>
            Pick it again
          </button>
        </>
      )}
    </section>
  );
}
