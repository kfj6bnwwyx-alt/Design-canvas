import { useRef, useState } from 'react';
import { CLAUDE_NAME, mentionAt, splitMentions, suggestNames } from '../shared/mentions.ts';

interface Props {
  value: string;
  onChange: (value: string) => void;
  /** Who can be mentioned (see `mentionable`). */
  names: string[];
  /** ⌘↵ (Ctrl+↵). */
  onSubmit: () => void;
  /** Esc, when no suggestions are open. */
  onEscape: (textarea: HTMLTextAreaElement) => void;
  label: string;
  placeholder: string;
  autoFocus?: boolean;
}

/**
 * A comment's text box: typing `@` suggests the people who can be mentioned
 * (and Claude); ↑/↓ move, ↵ or Tab picks, Esc closes the list.
 */
export function MentionField({ value, onChange, names, onSubmit, onEscape, label, placeholder, autoFocus }: Props) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [typing, setTyping] = useState<{ start: number; query: string } | null>(null);
  const [pick, setPick] = useState(0);
  const options = typing ? suggestNames(names, typing.query) : [];

  const follow = (el: HTMLTextAreaElement) => {
    const at = mentionAt(el.value, el.selectionStart);
    setTyping(at);
    if (at?.query !== typing?.query) setPick(0);
  };

  const choose = (name: string) => {
    const el = box.current;
    if (!el || !typing) return;
    const caret = el.selectionStart;
    const before = `${value.slice(0, typing.start)}@${name} `;
    onChange(before + value.slice(caret));
    setTyping(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(before.length, before.length);
    });
  };

  return (
    <div className="mention-field">
      <textarea
        ref={box}
        // biome-ignore lint/a11y/noAutofocus: dropping a pin starts typing, as in Figma
        autoFocus={autoFocus}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        maxLength={10_000}
        onChange={(e) => {
          onChange(e.target.value);
          follow(e.target);
        }}
        onSelect={(e) => follow(e.currentTarget)}
        onBlur={() => setTyping(null)}
        onKeyDown={(e) => {
          if (options.length) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const step = e.key === 'ArrowDown' ? 1 : -1;
              setPick((p) => (p + step + options.length) % options.length);
              return;
            }
            if ((e.key === 'Enter' && !e.metaKey && !e.ctrlKey) || e.key === 'Tab') {
              e.preventDefault();
              choose(options[Math.min(pick, options.length - 1)]);
              return;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setTyping(null);
              return;
            }
          }
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            onSubmit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onEscape(e.currentTarget);
          }
        }}
      />
      {options.length > 0 && (
        <ul className="mention-options" aria-label="Mention">
          {options.map((name, i) => (
            <li key={name}>
              <button
                type="button"
                tabIndex={-1}
                className={i === pick ? 'is-picked' : undefined}
                // Pick before the textarea loses focus and closes the list.
                onPointerDown={(e) => {
                  e.preventDefault();
                  choose(name);
                }}
              >
                @{name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A message's text with its mentions picked out. */
export function MessageText({ body, names }: { body: string; names: string[] }) {
  return (
    <>
      {splitMentions(body, names).map((s, i) =>
        s.mention ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional and never reorder
          <span key={i} className={`mention${s.mention === CLAUDE_NAME ? ' is-claude' : ''}`}>
            {s.text}
          </span>
        ) : (
          s.text
        ),
      )}
    </>
  );
}
