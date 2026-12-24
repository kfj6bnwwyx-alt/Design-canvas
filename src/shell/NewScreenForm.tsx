import { type FormEvent, useId, useState } from 'react';
import { pagesToOffer } from './addPages.ts';
import type { FrameModel } from './board.ts';
import { type ScreenSize, typedHeight, typedPath } from './newScreen.ts';
import { useSeenPages } from './seenPages.ts';
import { usePageSuggestions } from './usePageSuggestions.ts';
import { DEVICES } from './viewport.ts';
import './NewScreen.css';

interface Props {
  frames: FrameModel[];
  /** When the size is chosen here too (the Add menu, not a drawn rectangle): the device to start at. */
  sizeFrom?: string;
  /** The screen shows this page; `size` is what was chosen here, if it was. */
  onPage: (path: string, size: ScreenSize | null) => void;
}

/** What a new screen shows, and its size where that wasn't drawn. */
export function NewScreenForm({ frames, sizeFrom, onPage }: Props) {
  const [device, setDevice] = useState(sizeFrom ?? '');
  const [height, setHeight] = useState('');
  const [page, setPage] = useState('');
  const offered = pagesToOffer(useSeenPages(), frames, usePageSuggestions());
  const list = useId();
  const path = typedPath(page);
  const size = sizeFrom ? { device, height: typedHeight(height) } : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (path) onPage(path, size);
  };

  return (
    <form className="new-screen" onSubmit={submit}>
      {sizeFrom && <SizeFields device={device} onDevice={setDevice} height={height} onHeight={setHeight} />}
      <label className="new-screen-label" htmlFor={`${list}-page`}>
        Page of the app
      </label>
      <label className="field wide">
        <input
          id={`${list}-page`}
          value={page}
          onChange={(e) => setPage(e.target.value)}
          list={list}
          placeholder="/pricing"
          spellCheck={false}
          autoComplete="off"
        />
      </label>
      <datalist id={list}>
        {offered.map((o) => (
          <option key={o.page} value={o.page} />
        ))}
      </datalist>
      <button type="submit" className="primary wide" disabled={!path}>
        Add screen
      </button>
    </form>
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
  return (
    <div className="new-screen-size">
      <label className="field">
        <select value={device} onChange={(e) => onDevice(e.target.value)} aria-label="Screen size">
          {DEVICES.map((d) => (
            <option key={d.name} value={d.name}>
              {d.name} {d.width}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>H</span>
        <input
          value={height}
          inputMode="numeric"
          aria-label="Screen height"
          placeholder="Page’s"
          title="Leave empty for the screen to follow the height of its page"
          onChange={(e) => onHeight(e.target.value)}
        />
      </label>
    </div>
  );
}
