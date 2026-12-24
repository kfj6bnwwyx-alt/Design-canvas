import type { RunRow } from './runsView.ts';

/** The runs going at once, above the conversation: what each is about and doing, a way to its turn, and its own Stop. */
export function RunsStrip({
  rows,
  onShow,
  onStop,
}: {
  rows: RunRow[];
  onShow: (id: string) => void;
  onStop: (id: string) => void;
}) {
  if (!rows.length) return null;
  return (
    <section className="runs-strip" aria-label="Runs going">
      <p className="runs-strip-count">{rows.length} runs</p>
      <ul>
        {rows.map(({ id, number, about, status }) => (
          <li key={id}>
            <span className="agent-avatar" aria-hidden="true">
              {number}
            </span>
            <button type="button" className="runs-strip-show" title={about} onClick={() => onShow(id)}>
              <span className="runs-strip-about">{about}</span>
              <span className="runs-strip-status">{status?.text ?? 'Working on it'}</span>
            </button>
            <button type="button" className="runs-strip-stop" aria-label={`Stop: ${about}`} onClick={() => onStop(id)}>
              Stop
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
