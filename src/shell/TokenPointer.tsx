import { useState } from 'react';
import { followsNote, type TokenRow } from './tokenRows.ts';

interface Props {
  /** A token whose declaration is exactly `var(--other)`, or whose edit is one. */
  row: TokenRow & { pointsAt: string };
  /** Whether the token it points at is in the list, so there is a row to go to. */
  listed: boolean;
  /** Point the token at another: the reason it can't, or nothing. */
  onChange: (value: string) => string | null | undefined;
  /** Take the person to a token's row. */
  onGo: (name: string) => void;
}

/**
 * What a token points at, in the row of a token declared as `var(--other)`: the reference, a way to its row, and a field
 * to point it at another token (a name, or `var(--name)`), which says why it can't when the other is no token of the
 * page or would lead back here.
 */
export function TokenPointer({ row, listed, onChange, onGo }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [draftFor, setDraftFor] = useState(row.pointsAt);
  if (draftFor !== row.pointsAt) {
    setDraftFor(row.pointsAt);
    setDraft(null);
    setProblem(null);
  }
  const drop = () => {
    setDraft(null);
    setProblem(null);
  };
  const commit = () => {
    if (draft === null) return;
    const next = draft.trim();
    if (next === row.pointsAt || next === row.follows) return drop();
    const why = onChange(next);
    if (why) return setProblem(why);
    drop();
  };
  const reason = `${row.name}-points-problem`;
  const text = (
    <span className="token-follows" title={row.edited ? undefined : followsNote(row.follows ?? row.pointsAt)}>
      {row.follows}
    </span>
  );
  return (
    <div className="token-points">
      {listed ? (
        <button
          type="button"
          className="token-goto"
          aria-label={`Edit ${row.pointsAt}`}
          title={`Go to ${row.pointsAt}`}
          onClick={() => onGo(row.pointsAt)}
        >
          {text}
        </button>
      ) : (
        text
      )}
      <label className={`field${problem ? ' is-invalid' : ''}`} title={`Point ${row.name} at another token`}>
        <input
          type="text"
          aria-label={`${row.name} points at`}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? reason : undefined}
          data-canvas-undo={draft === null ? 'true' : undefined}
          spellCheck={false}
          placeholder="--other-token"
          value={draft ?? row.pointsAt}
          onChange={(e) => {
            setDraft(e.target.value);
            setProblem(null);
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') drop();
          }}
        />
      </label>
      {problem && (
        <p className="token-problem" id={reason} role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
