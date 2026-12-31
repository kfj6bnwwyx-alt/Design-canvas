import { headline, type MovedRow, notesOf } from './movedCheck.ts';
import type { Found } from './movedRun.ts';
import type { MadeNotice, MovedCheckApi } from './useMovedCheck.ts';
import './MovedNotice.css';

const NOT_MOVED = {
  unchanged: 'The code hasn’t changed since you asked, so there is nothing to compare.',
  deployed: 'The canvas can’t check this here: the site shows it once it’s deployed.',
  unheard: 'The canvas can’t check this here: it isn’t told of every change to the project’s files.',
};
export const ENDED = {
  stopped: 'Claude was stopped before it finished.',
  failed: 'Claude’s run failed before it finished.',
};

function Row({ row, goTo }: { row: MovedRow; goTo: (row: MovedRow) => void }) {
  return (
    <li>
      <button type="button" title={`${row.page}\n${row.what.join('\n')}`} onClick={() => goTo(row)}>
        <b>{row.label}</b> <span className="moved-page">{row.page}</span>
        <span className="moved-what">{row.what.join('; ')}</span>
      </button>
    </li>
  );
}

function foundSay(found: Found, name: string): string {
  if (found.is !== 'moved') return NOT_MOVED[found.is];
  return found.made === false ? `No component called ${name} was found` : headline(found.moved);
}

/** How its run ended comes first: what the places look like says nothing of whether it was made. */
const said = ({ name, ended, found }: MadeNotice): string =>
  found ? `${ended ? `${ENDED[ended]} ` : ''}${foundSay(found, name)}` : 'Looking at whether anything moved…';

function notesFor(found: Found | null, name: string): string[] {
  if (found?.is !== 'moved') return [];
  const unknown = found.made === null ? [`Whether there is a component called ${name} now couldn’t be told.`] : [];
  return [...unknown, ...notesOf(found.moved)];
}

/** What became of the places a component was put in: nothing moved, or which look different, each a way to it. */
export function MovedNotice({
  notice,
  goTo,
  dismiss,
}: Pick<MovedCheckApi, 'goTo' | 'dismiss'> & { notice: MadeNotice }) {
  const { key, name, found } = notice;
  const rows = found?.is === 'moved' ? found.moved.differ : [];
  return (
    <section className="app-down moved" aria-label={`What moved for ${name}`}>
      <div role="status">
        <b className="moved-name">{name}</b> <span>{said(notice)}</span>
      </div>
      {found && (
        <button type="button" onClick={() => dismiss(key)}>
          Dismiss
        </button>
      )}
      {rows.length > 0 && (
        <ul>
          {rows.map((row) => (
            <Row key={`${row.page}|${row.selector}`} row={row} goTo={goTo} />
          ))}
        </ul>
      )}
      {notesFor(found, name).map((note) => (
        <p key={note}>{note}</p>
      ))}
    </section>
  );
}
