import { useState } from 'react';
import type { TrackedEdit } from '../model/edits.ts';
import { elementLabel, shownText, tagOf } from './names.ts';
import { usePageName } from './pageName.ts';
import type { Match, ReanchorApi } from './useReanchor.ts';

/** A row's words for an element that can't be found, and the likely matches to pick it from. */
export function DetachedNote({ tracked: t, reanchor }: { tracked: TrackedEdit; reanchor: ReanchorApi }) {
  const [matches, setMatches] = useState<Match[] | null>(null);
  const nameOf = usePageName();
  const page = t.edit.element?.page;
  return (
    <div className="edit-detached">
      <p>Can’t find this element on {page && nameOf(page)}: it changed or is gone. The edit is kept.</p>
      {matches === null && (
        <button type="button" className="link-btn" onClick={() => void reanchor.find(t).then(setMatches)}>
          Show likely matches
        </button>
      )}
      {matches?.length === 0 && <p>Nothing on the page looks like it.</p>}
      {!!matches?.length && (
        <ul className="edit-matches" aria-label="Likely matches">
          {matches.map(({ frameId, el }) => (
            <li key={el.id}>
              <button type="button" title={el.selector} onClick={() => reanchor.pick(t, { frameId, el })}>
                {elementLabel(shownText(el), tagOf(el.html), el.classes)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
