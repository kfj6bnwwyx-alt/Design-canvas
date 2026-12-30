import { headline, type MovedRow, notesOf } from './movedCheck.ts';
import type { MadeNotice, MovedCheckApi } from './useMovedCheck.ts';
import './MovedNotice.css';

const NOTHING = 'The code hasn’t changed since you asked, so there is nothing to compare.';
const ENDED = { stopped: 'Claude was stopped before it finished.', failed: 'Claude’s run failed before it finished.' };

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

function said({ checking, got }: MadeNotice): string {
  if (checking) return 'Looking at whether anything moved…';
  return got ? headline(got) : NOTHING;
}

/** What became of the places a component was put in: nothing moved, or which look different, each a way to it. */
export function MovedNotice({
  notice,
  goTo,
  dismiss,
}: Pick<MovedCheckApi, 'goTo' | 'dismiss'> & { notice: MadeNotice }) {
  const { name, checking, ended, got } = notice;
  return (
    <section className="app-down moved" aria-label={`What moved for ${name}`}>
      <div role="status">
        <b className="moved-name">{name}</b> <span>{said(notice)}</span>
      </div>
      {!checking && (
        <button type="button" onClick={dismiss}>
          Dismiss
        </button>
      )}
      {!!got?.differ.length && (
        <ul>
          {got.differ.map((row) => (
            <Row key={`${row.page}|${row.selector}`} row={row} goTo={goTo} />
          ))}
        </ul>
      )}
      {[...(ended ? [ENDED[ended]] : []), ...(got ? notesOf(got) : [])].map((note) => (
        <p key={note}>{note}</p>
      ))}
    </section>
  );
}
