import { type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import { CLAUDE_NAME, mentionAt, splitMentions, suggestNames } from '../shared/mentions.ts';
import { mentionKey } from './mentionKeys.ts';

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
  const prefix = useId();
  const [typing, setTyping] = useState<{ start: number; query: string } | null>(null);
  const [pick, setPick] = useState(0);
  const options = typing ? suggestNames(names, typing.query) : [];

  // Text it starts with (a quoted passage) is written under, not before.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as the box opens
  useLayoutEffect(() => {
    if (autoFocus) box.current?.setSelectionRange(value.length, value.length);
  }, []);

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

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const key = mentionKey(e, options.length > 0);
    if (!key) return;
    e.preventDefault();
    if (key.do === 'move') setPick((p) => (p + key.step + options.length) % options.length);
    else if (key.do === 'pick') choose(options[Math.min(pick, options.length - 1)]);
    else if (key.do === 'submit') onSubmit();
    else if (key.do === 'escape') onEscape(e.currentTarget);
    else {
      e.stopPropagation();
      setTyping(null);
    }
  };

  return (
    <div className="mention-field">
      <textarea
        ref={box}
        // biome-ignore lint/a11y/noAutofocus: dropping a pin starts typing, as in Figma
        autoFocus={autoFocus}
        aria-label={label}
        // The list is what the textarea controls, so the option it points at is one of its own (the list stays a list).
        aria-controls={options.length > 0 ? `${prefix}-list` : undefined}
        aria-activedescendant={options.length > 0 ? `${prefix}-${Math.min(pick, options.length - 1)}` : undefined}
        placeholder={placeholder}
        value={value}
        maxLength={10_000}
        onChange={(e) => {
          onChange(e.target.value);
          follow(e.target);
        }}
        onSelect={(e) => follow(e.currentTarget)}
        onBlur={() => setTyping(null)}
        onKeyDown={onKeyDown}
      />
      {options.length > 0 && (
        <ul id={`${prefix}-list`} className="mention-options" aria-label="Mention">
          {options.map((name, i) => (
            <li key={name}>
              <button
                type="button"
                id={`${prefix}-${i}`}
                tabIndex={-1}
                aria-current={i === pick ? 'true' : undefined}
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
