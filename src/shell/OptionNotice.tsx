import { ENDED } from './MovedNotice.tsx';
import { optionHeadline, optionNotes } from './optionCheck.ts';
import { type OptionFound, UNCOMPARED } from './optionRun.ts';
import type { OptionCheckApi, PickedNotice } from './useOptionCheck.ts';

const foundSay = (found: OptionFound): string =>
  found.is === 'compared' ? optionHeadline(found) : `Not compared with the option: ${UNCOMPARED[found.why]}`;

/** How its run ended comes first: what it looks like now may be half of what was asked. */
const said = ({ ended, found }: PickedNotice): string =>
  found ? `${ended ? `${ENDED[ended]} ` : ''}${foundSay(found)}` : 'Comparing its sheet with the option…';

/** What became of a component changed to look like an option: alike, or which of its examples differ, each a way to it. */
export function OptionNotice({
  notice,
  goTo,
  dismiss,
}: Pick<OptionCheckApi, 'dismiss'> & { notice: PickedNotice; goTo: (screen: string, cell: string) => void }) {
  const { key, name, found } = notice;
  const compared = found?.is === 'compared' ? found : null;
  return (
    <section className="app-down moved" aria-label={`How ${name} compares with the option`}>
      <div role="status">
        <b className="moved-name">{name}</b> <span>{said(notice)}</span>
      </div>
      {found && (
        <button type="button" onClick={() => dismiss(key)}>
          Dismiss
        </button>
      )}
      {!!compared?.differ.length && (
        <ul>
          {compared.differ.map(({ cell, what }) => (
            <li key={cell}>
              <button type="button" title={`${cell}\n${what.join('\n')}`} onClick={() => goTo(compared.sheet, cell)}>
                <b>{cell}</b>
                <span className="moved-what">{what.join('; ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {(compared ? optionNotes(compared) : []).map((note) => (
        <p key={note}>{note}</p>
      ))}
    </section>
  );
}
