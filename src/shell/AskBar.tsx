import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { Box, View } from '../model/viewport.ts';
import { type AskRequest, type AskTarget, DEFAULT_OPTIONS } from '../shared/claude.ts';
import { draftSlug } from '../shared/drafts.ts';
import { askPrefill, withSeed } from './askPrefill.ts';
import { ASK_HEIGHT, askIconSpot, askSpot } from './askTarget.ts';
import { askDraft, useKeptText } from './claudeDraft.ts';
import { AskIcon } from './icons.tsx';
import { OptionCount } from './OptionCount.tsx';
import { RunPicker } from './RunPicker.tsx';
import { isSendKey } from './sendKey.ts';
import { useLatest } from './useLatest.ts';
import { useMeasuredHeight } from './useMeasuredHeight.ts';
import './Claude.css';
import { useAgentName } from './agentName.ts';

interface Props {
  /** What a request would be about; there's only a way to ask with something to ask about. */
  target: AskTarget | null;
  box: Box | null;
  /** Where its icon sits. */
  iconBox: Box | null;
  /** The pointer is on what's selected, so the icon shows. */
  pointerOn: boolean;
  view: View;
  stage: HTMLElement | null;
  /** Why Claude can't run here, if so. */
  unavailable: string | null;
  /** Goes up to open the box with the cursor in it. */
  focusSignal: number;
  /** Whether the agent takes a model and an effort: only Claude does. */
  choosesRun: boolean;
  onAsk: (request: AskRequest) => Promise<boolean>;
  /**
   * The bar at the element, drawn in place of the icon: it is given how to open the box, or null where Claude can't run.
   * While the box is open it isn't drawn.
   */
  bar?: (ask: BarAsk | null) => ReactNode;
}

export interface BarAsk {
  open: () => void;
  /** The bar's Ask, which takes the focus back when Esc closes the box. */
  button: RefObject<HTMLButtonElement | null>;
}

/** The box on the board offers Claude's models only: agents are changed in the panel. */
const CLAUDE = { id: 'claude', name: 'Claude' };

const placeholderFor = (target: AskTarget, isDraft: boolean, agent: string) => {
  if (target.element) return `Ask ${agent} to change this element…`;
  return isDraft ? 'What should this screen be?' : `Ask ${agent} to change this screen…`;
};

/** What the box is open for: going to something else closes it. */
const keyOf = (t: AskTarget | null) => t && `${t.page}|${t.device}|${t.element?.selector ?? ''}`;

interface BoxProps {
  target: AskTarget;
  left: number;
  top: number;
  measure: (el: HTMLElement | null) => void;
  /** Held above, so what's typed survives closing it and clicking around the board. */
  text: string;
  setText: (text: string) => void;
  choosesRun: boolean;
  /** Goes up as a sentence is put in the box: the person carries on at its end. */
  seeds: number;
  onAsk: (request: AskRequest) => Promise<boolean>;
  /** `restoreFocus`: Esc, which puts the focus back on the icon that opened the box. */
  onClose: (restoreFocus?: boolean) => void;
}

/** The box itself. It updates what's selected; drawing several options to choose from is something to opt into. */
function AskBox({ target, left, top, measure, text, setText, choosesRun, seeds, onAsk, onClose }: BoxProps) {
  const agent = useAgentName();
  const [exploring, setExploring] = useState(false);
  const [count, setCount] = useState(DEFAULT_OPTIONS);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const field = input.current;
    if (!field) return;
    field.focus();
    if (!seeds) return;
    field.setSelectionRange(field.value.length, field.value.length);
    field.scrollTop = field.scrollHeight;
  }, [seeds]);

  const isDraft = !!draftSlug(target.page) && !target.element;
  const wrote = text.trim();
  // A draft's own text can be the brief, so an empty box still has something to go on.
  const canSend = !!wrote || isDraft;

  const send = () => {
    if (!canSend) return;
    const fallback = exploring
      ? 'Explore options for this draft. Its text says what it should be.'
      : 'Build this draft. Its text says what it should be.';
    const mode = exploring ? 'explore' : 'change';
    // What was written comes back if it couldn't be sent: the panel says why.
    onAsk({ prompt: wrote || fallback, mode, target, ...(exploring && { count }) }).then((sent) => {
      if (!sent) setText(wrote);
    });
    setText('');
    onClose();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (isSendKey(e)) {
      e.preventDefault();
      send();
    }
    if (e.key === 'Escape') onClose(true);
  };

  return (
    // Presses here don't select or pan the board behind it.
    <div ref={measure} className="ask-bar" style={{ left, top }} onPointerDown={(e) => e.stopPropagation()}>
      <textarea
        ref={input}
        rows={1}
        aria-label={`Ask ${agent}`}
        placeholder={placeholderFor(target, isDraft, agent)}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="ask-actions">
        <button
          type="button"
          className="ask-explore"
          aria-pressed={exploring}
          title="Draw several versions to choose between, instead of changing this one"
          onClick={() => setExploring(!exploring)}
        >
          Explore options
        </button>
        {exploring && <OptionCount count={count} onCount={setCount} />}
        <button type="button" className="ask-send" disabled={!canSend} onClick={send}>
          {exploring ? `Draw ${count} options` : isDraft ? 'Build' : `Ask ${agent}`}
        </button>
      </div>
      {choosesRun && <RunPicker agent={CLAUDE} />}
    </div>
  );
}

/**
 * Asking Claude about what's selected: a tiny icon at its top right while the pointer is on it, which opens the box.
 * Otherwise nothing here gets in the way of the page.
 */
export function AskBar(props: Props) {
  const { target, box, iconBox, pointerOn, view, stage, unavailable, focusSignal, onAsk, bar } = props;
  const agent = useAgentName();
  const [text, setText] = useKeptText(askDraft);
  const [openFor, setOpenFor] = useState<string | null>(null);
  const [measure, height] = useMeasuredHeight(ASK_HEIGHT);
  const icon = useRef<HTMLButtonElement>(null);
  const key = keyOf(target);
  const latestKey = useLatest(key);
  if (openFor && openFor !== key) setOpenFor(null);

  // A new draft opens it: saying what the draft should be is the next thing to do.
  useEffect(() => {
    if (focusSignal) setOpenFor(latestKey.current);
  }, [focusSignal, latestKey]);

  // A sentence begun elsewhere in the panel opens the box with it, on what is selected, keeping what was typed.
  const prefill = useSyncExternalStore(askPrefill.subscribe, askPrefill.take);
  const taken = useRef(prefill?.n ?? 0);
  const [seeds, setSeeds] = useState(0);
  useEffect(() => {
    if (!prefill || prefill.n === taken.current) return;
    taken.current = prefill.n;
    const earlier = askDraft.seed;
    askDraft.seed = prefill.text;
    setText((was) => withSeed(was, prefill.text, earlier));
    setSeeds(prefill.n);
    setOpenFor(latestKey.current);
  }, [prefill, latestKey, setText]);
  useEffect(() => askPrefill.askable(!unavailable), [unavailable]);

  if (!target || !box || !iconBox || !stage) return null;
  if (unavailable) return bar?.(null) ?? null;
  const size = { width: stage.clientWidth, height: stage.clientHeight };
  const open = openFor === key;
  const iconSpot = askIconSpot(iconBox, view, size);
  const spot = askSpot(box, view, size, height);

  return (
    <>
      {bar ? (
        !open && bar({ open: () => setOpenFor(key), button: icon })
      ) : (
        <button
          type="button"
          className={`ask-icon${pointerOn ? ' is-near' : ''}${open ? ' is-open' : ''}`}
          ref={icon}
          style={iconSpot}
          aria-label={`Ask ${agent} about this`}
          aria-expanded={open}
          title={`Ask ${agent}`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setOpenFor(open ? null : key)}
        >
          <AskIcon />
        </button>
      )}
      {open && (
        <AskBox
          key={key}
          target={target}
          left={spot.left}
          top={spot.top}
          measure={measure}
          text={text}
          setText={setText}
          choosesRun={props.choosesRun}
          seeds={seeds}
          onAsk={onAsk}
          onClose={(restoreFocus) => {
            setOpenFor(null);
            if (restoreFocus) requestAnimationFrame(() => icon.current?.focus());
          }}
        />
      )}
    </>
  );
}
