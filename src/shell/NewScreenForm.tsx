import { type FormEvent, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { pagesToOffer } from '../model/addPages.ts';
import type { FrameModel } from '../model/board.ts';
import { type ScreenSize, typedHeight, typedPath } from '../model/newScreen.ts';
import { DEVICES } from '../model/viewport.ts';
import { useAgentName } from './agentName.ts';
import { useSeenPages } from './seenPages.ts';
import { isSendKey } from './sendKey.ts';
import { usePageSuggestions } from './usePageSuggestions.ts';
import './NewScreen.css';

interface Props {
  frames: FrameModel[];
  /** When the size is chosen here too (the Add menu, not a drawn rectangle): the device to start at. */
  sizeFrom?: string;
  /** Told each size as it's chosen. */
  onSize?: (size: ScreenSize) => void;
  /** Why the screen can't be added at that size, which holds the button. */
  why?: string | null;
  /** The canvas has no app, so there are no pages to show: drafts only. */
  noApp: boolean;
  /** Why Claude can't run here, if so: a draft is then made empty. */
  unavailable: string | null;
  /** The screen shows this page; `size` is what was chosen here, if it was. */
  onPage: (path: string, size: ScreenSize | null) => void;
  /** The screen is a new draft, for Claude to make what `prompt` says, or empty with none. */
  onDraft: (prompt: string, size: ScreenSize | null) => void;
}

type Shows = 'page' | 'draft';

/** What a new screen shows, and its size where that wasn't drawn. */
export function NewScreenForm({ frames, sizeFrom, onSize, why, noApp, unavailable, onPage, onDraft }: Props) {
  const [device, setDevice] = useState(sizeFrom ?? '');
  const [height, setHeight] = useState('');
  const [chosen, setChosen] = useState<Shows>('page');
  const [page, setPage] = useState('');
  const [prompt, setPrompt] = useState('');
  const shows: Shows = noApp ? 'draft' : chosen;
  const size = sizeFrom ? { device, height: typedHeight(height) } : null;
  const path = typedPath(page);
  const wanted = prompt.trim();
  const ready = !why && (shows === 'page' ? !!path : !!unavailable || !!wanted);
  /** A size field changed: keep it, and say the size as it stands. */
  const resize = (nextDevice: string, nextHeight: string) => {
    setDevice(nextDevice);
    setHeight(nextHeight);
    onSize?.({ device: nextDevice, height: typedHeight(nextHeight) });
  };
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const switched = useRef(false);
  // Chosen by hand: the keyboard goes on into what it asks.
  useEffect(() => {
    if (switched.current) field.current?.focus();
    switched.current = false;
  });

  const send = () => {
    if (!ready) return;
    if (shows === 'draft') onDraft(unavailable ? '' : wanted, size);
    else if (path) onPage(path, size);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send();
  };

  return (
    <form className="new-screen" onSubmit={submit}>
      {sizeFrom && (
        <SizeFields
          device={device}
          onDevice={(name) => resize(name, height)}
          height={height}
          onHeight={(text) => resize(device, text)}
        />
      )}
      {why && <p className="new-screen-why">{why}</p>}
      {!noApp && (
        <ShowsChoice
          shows={shows}
          onShows={(next) => {
            switched.current = true;
            setChosen(next);
          }}
        />
      )}
      {shows === 'page' ? (
        <PageField frames={frames} value={page} onChange={setPage} field={field} />
      ) : (
        <DraftField unavailable={unavailable} value={prompt} onChange={setPrompt} onSend={send} field={field} />
      )}
      <button type="submit" className="primary wide" disabled={!ready}>
        {shows === 'page' ? 'Add screen' : unavailable ? 'Empty draft' : 'Build'}
      </button>
    </form>
  );
}

function ShowsChoice({ shows, onShows }: { shows: Shows; onShows: (shows: Shows) => void }) {
  const agent = useAgentName();
  const choices: { value: Shows; label: string }[] = [
    { value: 'page', label: 'A page of the app' },
    { value: 'draft', label: `Ask ${agent} to draft it` },
  ];
  return (
    <div className="new-screen-choice">
      {choices.map((c) => (
        <button type="button" key={c.value} aria-pressed={shows === c.value} onClick={() => onShows(c.value)}>
          {c.label}
        </button>
      ))}
    </div>
  );
}

type FieldRef = RefObject<(HTMLInputElement & HTMLTextAreaElement) | null>;

function PageField({
  frames,
  value,
  onChange,
  field,
}: {
  frames: FrameModel[];
  value: string;
  onChange: (text: string) => void;
  field: FieldRef;
}) {
  const offered = pagesToOffer(useSeenPages(), frames, usePageSuggestions());
  const list = useId();
  return (
    <>
      <label className="field wide">
        <input
          ref={field}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          list={list}
          aria-label="Page of the app"
          placeholder="Page, such as /pricing"
          spellCheck={false}
          autoComplete="off"
        />
      </label>
      <datalist id={list}>
        {offered.map((o) => (
          <option key={o.page} value={o.page} />
        ))}
      </datalist>
    </>
  );
}

function DraftField({
  unavailable,
  value,
  onChange,
  onSend,
  field,
}: {
  unavailable: string | null;
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  field: FieldRef;
}) {
  // With Claude not to be had, there is nothing to say to it: the draft is made empty, to be written by hand.
  if (unavailable) return <p className="new-screen-why">{unavailable}</p>;
  return (
    <textarea
      ref={field}
      rows={2}
      aria-label="What should this screen be?"
      placeholder="What should this screen be?"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (!isSendKey(e)) return;
        e.preventDefault();
        onSend();
      }}
    />
  );
}

function SizeFields({
  device,
  onDevice,
  height,
  onHeight,
}: {
  device: string;
  onDevice: (name: string) => void;
  height: string;
  onHeight: (text: string) => void;
}) {
  const id = useId();
  return (
    <div className="new-screen-size">
      <label htmlFor={`${id}-device`}>Device</label>
      <label htmlFor={`${id}-height`}>Height</label>
      <div className="field">
        <select id={`${id}-device`} value={device} onChange={(e) => onDevice(e.target.value)}>
          {DEVICES.map((d) => (
            <option key={d.name} value={d.name}>
              {d.name} {d.width}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <input
          id={`${id}-height`}
          value={height}
          inputMode="numeric"
          placeholder="Auto"
          title="Leave empty for the screen to follow the height of its page"
          onChange={(e) => onHeight(e.target.value)}
        />
      </div>
    </div>
  );
}
