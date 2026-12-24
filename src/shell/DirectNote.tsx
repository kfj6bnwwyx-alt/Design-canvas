import { useId } from 'react';
import type { DirectRow, WrittenFailure } from './directSwaps.ts';
import './Direct.css';

/** An edit's line on having the canvas write it: the button and the place, or why it can't be. */
export function DirectNote({ row, onApply }: { row: DirectRow | null; onApply: () => void }) {
  const why = useId();
  if (!row) return null;
  if (row.kind === 'looking') return <p className="edit-direct">Looking in the source…</p>;
  if (row.kind === 'refused') return <p className="edit-direct">{row.why}</p>;
  const { action, place, title, alike, blocked } = row;
  return (
    <p className="edit-direct">
      <button
        type="button"
        className="link-btn"
        // Not `disabled`, which would keep the reason from anyone who can't hover.
        aria-disabled={blocked !== null}
        aria-describedby={blocked === null ? undefined : why}
        title={blocked ?? title}
        // Only a press by hand writes to source: never a click a script makes.
        onClick={(e) => {
          if (e.nativeEvent.isTrusted && blocked === null) onApply();
        }}
      >
        <span className="direct-action">{action}</span>
        {place && <span className="direct-place">· {place}</span>}
      </button>
      {alike && <span className="direct-alike">{alike}</span>}
      {blocked !== null && (
        <span id={why} className="sr-only">
          {blocked}
        </span>
      )}
    </p>
  );
}

/** A write the page didn't show: that, what became of it, and what was measured, each on its own line. */
export function WrittenNote({ failure: { label, words, measured, whole } }: { failure: WrittenFailure }) {
  return (
    <>
      <p className="edit-direct">Written, but the page didn’t show it.</p>
      <p className="edit-state is-failed">
        {label}
        <span className="edit-reason">: {words}</span>
      </p>
      {measured && (
        <p className="edit-state" title={whole}>
          <span aria-hidden="true">{measured}</span>
          <span className="sr-only">{whole}</span>
        </p>
      )}
    </>
  );
}

/** The person's switch for this project, under Send. */
export function DirectSwitch({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <label
      className="direct-switch"
      title="An edit that only swaps one class for another gets an Apply directly button, which writes it to your source without an agent. Kept in this browser, for this project."
    >
      <input type="checkbox" role="switch" aria-checked={on} checked={on} onChange={onToggle} />
      <span>Write simple class swaps directly</span>
    </label>
  );
}
