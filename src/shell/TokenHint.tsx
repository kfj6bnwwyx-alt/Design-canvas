import { type MouseEvent, useSyncExternalStore } from 'react';
import type { StyleProp } from '../shared/protocol.ts';
import { restAfterGone } from './panelFocus.ts';
import type { GroupProps } from './StyleGroups.tsx';
import { hintFor, type TokenHints, tokenHints } from './tokenHint.ts';

interface Props {
  group: GroupProps;
  /** The properties of the group's fields. */
  props: readonly StyleProp[];
  hints?: TokenHints;
}

/** One line at most under a group's fields, where a token names the use of the raw value just picked. */
export function TokenHint({ group, props, hints = tokenHints }: Props) {
  useSyncExternalStore(hints.subscribe, hints.version);
  const { el, changed, onChange, readOnly } = group;
  const hint = readOnly ? null : hintFor(props, el.tokens, changed, group, hints.isClosed);
  if (!hint) return null;
  // Either button takes the line away with it: the focus rests on the panel, not on the body, where ⌫ deletes.
  const leave = (e: MouseEvent<HTMLButtonElement>) => {
    if (document.activeElement === e.currentTarget) restAfterGone(e.currentTarget);
  };
  return (
    <p className="token-hint">
      <button
        type="button"
        className="token-hint-use"
        title={`Use ${hint.token}`}
        onClick={(e) => {
          leave(e);
          for (const prop of hint.props) onChange(prop, `var(${hint.token})`);
        }}
      >
        Use <code>{hint.token}</code>
      </button>
      <button
        type="button"
        className="icon"
        aria-label="Close this suggestion"
        title="Close this suggestion"
        onClick={(e) => {
          leave(e);
          hints.close(hint.props);
        }}
      >
        ×
      </button>
    </p>
  );
}
