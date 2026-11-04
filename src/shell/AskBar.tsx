import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { type AskRequest, type AskTarget, DEFAULT_OPTIONS, MAX_OPTIONS, MIN_OPTIONS } from '../shared/claude.ts';
import { draftSlug } from '../shared/drafts.ts';
import { askSpot } from './askTarget.ts';
import type { Box, View } from './viewport.ts';
import './Claude.css';

interface Props {
  /** What a request would be about; the box only shows with something to ask about. */
  target: AskTarget | null;
  box: Box | null;
  view: View;
  stage: HTMLElement | null;
  /** Why Claude can't run here, if so. */
  unavailable: string | null;
  /** Goes up to put the cursor in the box. */
  focusSignal: number;
  onAsk: (request: AskRequest) => void;
}

const COUNTS = Array.from({ length: MAX_OPTIONS - MIN_OPTIONS + 1 }, (_, i) => MIN_OPTIONS + i);

const placeholderFor = (target: AskTarget, isDraft: boolean) => {
  if (target.element) return 'Ask Claude to change this element…';
  return isDraft ? 'What should this screen be?' : 'Ask Claude to change this screen…';
};

/** The box under the selected screen or element, for asking Claude to change it or to explore options for it. */
export function AskBar({ target, box, view, stage, unavailable, focusSignal, onAsk }: Props) {
  // Held here, so what's typed survives clicking around the board.
  const [text, setText] = useState('');
  const [count, setCount] = useState(DEFAULT_OPTIONS);
  const input = useRef<HTMLTextAreaElement>(null);

  // Only a new signal moves the cursor here.
  useEffect(() => {
    if (focusSignal) input.current?.focus();
  }, [focusSignal]);

  if (!target || !box || !stage || unavailable) return null;
  const isDraft = !!draftSlug(target.page) && !target.element;
  const spot = askSpot(box, view, { width: stage.clientWidth, height: stage.clientHeight });
  const wrote = text.trim();
  // A draft's own text can be the brief, so an empty box still has something to go on.
  const canSend = !!wrote || isDraft;

  const send = (mode: AskRequest['mode']) => {
    if (!canSend) return;
    const fallback =
      mode === 'explore'
        ? 'Explore options for this draft. Its text says what it should be.'
        : 'Build this draft. Its text says what it should be.';
    onAsk({ prompt: wrote || fallback, mode, target, ...(mode === 'explore' && { count }) });
    setText('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send('change');
    }
    if (e.key === 'Escape') e.currentTarget.blur();
  };

  return (
    // Presses here don't select or pan the board behind it.
    <div className="ask-bar" style={{ left: spot.left, top: spot.top }} onPointerDown={(e) => e.stopPropagation()}>
      <textarea
        ref={input}
        rows={1}
        aria-label="Ask Claude"
        placeholder={placeholderFor(target, isDraft)}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="ask-actions">
        <button type="button" className="ask-explore" disabled={!canSend} onClick={() => send('explore')}>
          Explore
        </button>
        <select
          className="ask-count"
          aria-label="How many options"
          value={count}
          onChange={(e) => setCount(Number(e.target.value))}
        >
          {COUNTS.map((n) => (
            <option key={n} value={n}>
              {n} options
            </option>
          ))}
        </select>
        <button type="button" className="ask-send" disabled={!canSend} onClick={() => send('change')}>
          {isDraft ? 'Build' : 'Ask Claude'}
        </button>
      </div>
    </div>
  );
}
