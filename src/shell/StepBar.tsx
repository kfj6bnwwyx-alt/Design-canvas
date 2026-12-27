// The controls under the screen being stepped through.

interface Props {
  label: string;
  /** Where the shown screen is, from 0. */
  at: number;
  count: number;
  by: (by: 1 | -1) => void;
  close: () => void;
}

export function StepBar({ label, at, count, by, close }: Props) {
  const place = `${at + 1} of ${count}`;
  return (
    <div className="step-bar">
      <button type="button" disabled={at <= 0} onClick={() => by(-1)}>
        Previous
      </button>
      <p className="step-place">
        <span className="step-label" title={label}>
          {label}
        </span>
        <span className="step-count">{place}</span>
      </p>
      <button type="button" disabled={at >= count - 1} onClick={() => by(1)}>
        Next
      </button>
      <button type="button" onClick={close}>
        Close
      </button>
      <p className="step-said" role="status">
        {label}, {place}
      </p>
    </div>
  );
}
