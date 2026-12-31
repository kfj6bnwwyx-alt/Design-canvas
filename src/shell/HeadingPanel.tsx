import { useState } from 'react';
import type { Heading } from '../model/board.ts';
import {
  HEADING_SIZE_NAMES,
  HEADING_SIZES,
  type HeadingAlign,
  MAX_HEADING_SUB,
  MAX_HEADING_TEXT,
  oneLine,
} from '../model/headings.ts';

interface HeadingProps {
  heading: Heading;
  onChange: (patch: Partial<Heading>) => void;
  onEdit: () => void;
  /** A copy beside it, or why there can't be one now (duplicates.ts). */
  onDuplicate: (() => void) | string;
  onDelete: () => void;
}

/**
 * A text field for a line of a heading. What's typed reaches the board as it's typed, unless it's empty, which the text
 * line can't be: it keeps its last words, and the field shows them again when it's left.
 */
function LineField({
  value,
  label,
  placeholder,
  max,
  required,
  onChange,
}: {
  value: string;
  label: string;
  placeholder?: string;
  max: number;
  required?: boolean;
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="field wide">
      <input
        value={draft ?? value}
        placeholder={placeholder}
        maxLength={max}
        spellCheck={false}
        aria-label={label}
        onChange={(e) => {
          setDraft(e.target.value);
          const next = oneLine(e.target.value, max);
          if (next || !required) onChange(next);
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  );
}

const SIDES: { align: HeadingAlign; label: string; title: string }[] = [
  { align: 'left', label: 'Right', title: 'The text starts at its point and grows to the right' },
  {
    align: 'right',
    label: 'Left',
    title: 'The text ends at its point and grows to the left: for a heading left of a row',
  },
];

/** Properties of the selected heading. */
export function HeadingPanel({ heading, onChange, onEdit, onDuplicate, onDelete }: HeadingProps) {
  const align: HeadingAlign = heading.align ?? 'left';
  return (
    <section className="selection">
      <header className="sel-head">
        <span className="sel-name">Heading</span>
      </header>
      <div className="group">
        <h3>Text</h3>
        <LineField
          value={heading.text}
          label="Heading text"
          max={MAX_HEADING_TEXT}
          required
          onChange={(text) => onChange({ text })}
        />
        <LineField
          value={heading.sub ?? ''}
          label="Second line"
          placeholder="Second line (optional)"
          max={MAX_HEADING_SUB}
          onChange={(sub) => onChange({ sub: sub || undefined })}
        />
      </div>
      <div className="group">
        <h3>Size</h3>
        <div role="group" aria-label="Heading size">
          {HEADING_SIZES.map((size) => (
            <button
              type="button"
              key={size}
              className={`text-btn${heading.size === size ? ' is-on' : ''}`}
              aria-pressed={heading.size === size}
              onClick={() => onChange({ size })}
            >
              {HEADING_SIZE_NAMES[size]}
            </button>
          ))}
        </div>
        <p className="hint">Zoomed out, it stays readable: it never draws smaller than its size on screen.</p>
      </div>
      <div className="group">
        <h3>Grows to the</h3>
        <div role="group" aria-label="Which way the text grows">
          {SIDES.map((s) => (
            <button
              type="button"
              key={s.align}
              className={`text-btn${align === s.align ? ' is-on' : ''}`}
              aria-pressed={align === s.align}
              title={s.title}
              onClick={() => onChange({ align: s.align === 'right' ? 'right' : undefined })}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <footer className="panel-foot">
        <button type="button" className="text-btn" onClick={onEdit} title="Double-click the heading">
          Edit text
        </button>
        <button
          type="button"
          className="text-btn"
          onClick={() => typeof onDuplicate === 'function' && onDuplicate()}
          disabled={typeof onDuplicate === 'string'}
          title={typeof onDuplicate === 'string' ? onDuplicate : 'Copy this heading beside it  ⌘D'}
        >
          Duplicate
        </button>
        <button type="button" className="text-btn danger" onClick={onDelete} title="Delete heading  ⌫">
          Delete heading
        </button>
      </footer>
    </section>
  );
}
