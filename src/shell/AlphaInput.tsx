import { type KeyboardEvent, useRef, useState } from 'react';
import { stepAlpha, typedAlpha } from './alpha.ts';
import { useDraftCommit } from './draftCommit.ts';
import { useSentValue } from './useSentValue.ts';

interface Props {
  /** What it's the alpha of, for the screen reader and the tooltip. */
  prop: string;
  /** Whole percent, 0–100. */
  percent: number;
  onChange: (percent: number) => void;
  disabled?: boolean;
}

/** A colour's alpha in percent: type and press Enter, or use ↑/↓ (Shift = ×10). */
export function AlphaInput({ prop, percent, onChange, disabled }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  // A typed draft is dropped when the value changes underneath it.
  const [draftFor, setDraftFor] = useState(percent);
  if (draftFor !== percent) {
    setDraftFor(percent);
    setDraft(null);
  }

  const sent = useSentValue(percent);
  const send = (next: number) => {
    sent.remember(next);
    onChange(next);
  };

  const commit = () => {
    if (draft === null) return;
    const typed = typedAlpha(draft);
    setDraft(null);
    if (typed !== null && typed !== percent) send(typed);
  };

  const input = useRef<HTMLInputElement>(null);
  useDraftCommit(input, commit);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') return commit();
    if (e.key === 'Escape') return setDraft(null);
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const from = sent.start(() => percent);
    send(stepAlpha(from, e.key === 'ArrowUp' ? 1 : -1, e.shiftKey));
  };

  return (
    <input
      ref={input}
      type="text"
      className="color-alpha"
      inputMode="numeric"
      aria-label={`${prop} alpha`}
      title={`${prop} alpha, in percent`}
      data-canvas-undo={draft === null ? 'true' : undefined}
      disabled={disabled}
      value={draft ?? `${percent}%`}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
    />
  );
}
