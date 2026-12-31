import { useState } from 'react';
import type { HeightSource } from '../model/fit.ts';

/** A screen's height: following its page unless someone types one in. */
export function HeightField({
  height,
  source,
  full,
  onHeight,
  onFit,
}: {
  height: number;
  source: HeightSource;
  full: number | undefined;
  onHeight: (height: number) => void;
  onFit: () => void;
}) {
  const [draft, setDraft] = useState(String(height));
  const commit = () => {
    const value = Number(draft);
    // Passing through the field without changing it mustn't stop the screen following its page.
    if (value === height) return;
    if (draft.trim() && Number.isFinite(value) && value > 0) onHeight(value);
    else setDraft(String(height));
  };
  return (
    <>
      <div className="height-row">
        <label className="field">
          <span>H</span>
          <input
            value={draft}
            inputMode="numeric"
            aria-label="Screen height"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
        </label>
        <button
          type="button"
          className={`text-btn${source === 'page' ? ' is-on' : ''}`}
          aria-pressed={source === 'page'}
          onClick={onFit}
          title={source === 'set' ? 'Follow the height of the page' : 'Measure the page again'}
        >
          Fit
        </button>
      </div>
      {!!full && (
        <p className="hint">
          The page is {full.toLocaleString('en')}px tall, so it scrolls in the screen. Type a height to see more.
        </p>
      )}
      {source === 'window' && (
        <p className="hint">This page sizes itself to the window, so it scrolls in the screen.</p>
      )}
    </>
  );
}
