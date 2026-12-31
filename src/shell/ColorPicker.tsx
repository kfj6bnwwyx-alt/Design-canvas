// The colour picker (SPEC.md, "The colour picker"): a box to type any notation, a slider for each of lightness, chroma,
// hue and alpha, and the format the next pick is written in.

import { type CSSProperties, type KeyboardEvent, useRef, useState } from 'react';
import { round } from '../model/colorSpaces.ts';
import type { ColorFormat } from './colorFormat.ts';
import { PART_MAX, type Part, track } from './colorTracks.ts';
import { useDraftCommit } from './draftCommit.ts';
import { fitted, inSrgb, type Oklch, toOklch } from './oklch.ts';
import { usePickedColor } from './usePickedColor.ts';
import './ColorPicker.css';

export interface ColorPickerProps {
  value: string;
  format: ColorFormat;
  /** False for a triplet, which has no alpha and keeps its own form. */
  alpha: boolean;
  /** The text the value was written as, for how a new one is written. */
  like?: string;
  onValue: (css: string) => void;
  /** The format was changed: the colour as it now reads, for a form that takes what it shows. */
  onFormat?: (css: string) => void;
  label: string;
  readName?: (name: string) => string | null;
}

interface EyeDropperApi {
  new (): { open: () => Promise<{ sRGBHex: string }> };
}
const eyeDropper = (): EyeDropperApi | undefined => (window as { EyeDropper?: EyeDropperApi }).EyeDropper;

const FORMATS: Record<ColorFormat, string> = { oklch: 'OKLCH', hex: 'Hex', rgb: 'RGB', hsl: 'HSL' };

const SLIDERS: Record<Part, { name: string; step: number; drag: number; shown: (n: number) => string }> = {
  l: { name: 'Lightness', step: 0.01, drag: 0.001, shown: (n) => `${round(n * 100, 0)}%` },
  c: { name: 'Chroma', step: 0.01, drag: 0.001, shown: (n) => String(round(n, 2)) },
  h: { name: 'Hue', step: 1, drag: 0.1, shown: (n) => `${round(n, 0)}°` },
  a: { name: 'Alpha', step: 0.01, drag: 0.01, shown: (n) => `${round(n * 100, 0)}%` },
};

const ARROWS: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 };

interface SliderProps {
  part: Part;
  color: Oklch;
  onChange: (value: number) => void;
}

function Slider({ part, color, onChange }: SliderProps) {
  const { name, step, drag, shown } = SLIDERS[part];
  const value = color[part];
  const { background, srgbUntil } = track(part, color);
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const way = ARROWS[e.key];
    if (way === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    const next = round(value + way * step * (e.shiftKey ? 10 : 1), 4);
    onChange(Math.max(0, Math.min(PART_MAX[part], next)));
  };
  const marked = srgbUntil !== undefined && srgbUntil < PART_MAX[part];
  return (
    <div className="picker-slider">
      <span aria-hidden="true">{name}</span>
      <span className="picker-track" style={{ '--track': background } as CSSProperties}>
        <input
          type="range"
          aria-label={name}
          aria-valuetext={shown(value)}
          data-canvas-undo="true"
          min={0}
          max={PART_MAX[part]}
          step={drag}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          onKeyDown={onKeyDown}
        />
        {marked && (
          <span
            className="picker-limit"
            title="Standard screens stop here"
            style={{ '--at': srgbUntil / PART_MAX[part] } as CSSProperties}
          />
        )}
      </span>
      <span className="picker-value" aria-hidden="true">
        {shown(value)}
      </span>
    </div>
  );
}

interface BoxProps {
  text: string;
  take: (typed: string) => string | null;
}

/** The colour as text, to read or to type over in any notation. */
function ValueBox({ text, take }: BoxProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const drop = () => {
    setDraft(null);
    setProblem(null);
  };
  const commit = () => {
    if (draft === null || draft.trim() === text) return drop();
    const why = take(draft);
    if (why) return setProblem(why);
    drop();
  };
  useDraftCommit(input, commit);
  return (
    <>
      <input
        ref={input}
        type="text"
        className="picker-text"
        aria-label="Colour value"
        aria-invalid={problem ? true : undefined}
        data-canvas-undo={draft === null ? 'true' : undefined}
        spellCheck={false}
        value={draft ?? text}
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
      {problem && (
        <p className="picker-problem" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}

export function ColorPicker({ value, format, alpha, like, onValue, onFormat, label, readName }: ColorPickerProps) {
  const picked = usePickedColor(value, format, like, onValue, { fixed: !alpha, readName });
  // A format that can't go past sRGB writes, and so shows, the chroma that fits it.
  const shown = picked.format === 'oklch' ? picked.color : fitted(picked.color);
  const parts: Part[] = alpha ? ['l', 'c', 'h', 'a'] : ['l', 'c', 'h'];
  const Dropper = eyeDropper();
  const fromScreen = async () => {
    // Closing the eyedropper without a pick rejects, and changes nothing.
    const hex = await new (Dropper as EyeDropperApi)().open().then(
      (r) => r.sRGBHex,
      () => null,
    );
    const color = hex && toOklch(hex);
    if (color) picked.change({ l: color.l, c: color.c, h: color.h });
  };
  return (
    <fieldset className="color-picker" aria-label={label}>
      <div className="picker-head">
        <span className="picker-swatch" style={{ '--color': picked.text } as CSSProperties} />
        <ValueBox text={picked.text} take={picked.type} />
      </div>
      {parts.map((part) => (
        <Slider key={part} part={part} color={shown} onChange={(n) => picked.change({ [part]: n })} />
      ))}
      <div className="picker-foot">
        {alpha && (
          <label className="picker-format">
            <span>Format</span>
            <select
              data-canvas-undo="true"
              value={picked.format}
              onChange={(e) => {
                const css = picked.setFormat(e.target.value as ColorFormat);
                onFormat?.(css);
              }}
            >
              {Object.entries(FORMATS).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        {Dropper && (
          <button type="button" onClick={fromScreen}>
            Pick from the screen
          </button>
        )}
      </div>
      {picked.format === 'oklch' && !inSrgb(picked.color) && <p className="picker-note">Too vivid for some screens</p>}
    </fieldset>
  );
}
