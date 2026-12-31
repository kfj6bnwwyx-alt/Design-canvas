import { MAX_OPTIONS, MIN_OPTIONS } from '../shared/claude.ts';

const COUNTS = Array.from({ length: MAX_OPTIONS - MIN_OPTIONS + 1 }, (_, i) => MIN_OPTIONS + i);

/** How many options Claude is to draw. */
export function OptionCount({ count, onCount }: { count: number; onCount: (count: number) => void }) {
  return (
    <select
      className="ask-count"
      aria-label="How many options"
      value={count}
      onChange={(e) => onCount(Number(e.target.value))}
    >
      {COUNTS.map((n) => (
        <option key={n} value={n}>
          {n}
        </option>
      ))}
    </select>
  );
}
