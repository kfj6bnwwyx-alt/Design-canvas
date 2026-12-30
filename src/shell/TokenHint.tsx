import { useSyncExternalStore } from 'react';
import type { StyleProp } from '../shared/protocol.ts';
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
  return (
    <p className="token-hint">
      <button
        type="button"
        className="token-hint-use"
        onClick={() => {
          for (const prop of hint.props) onChange(prop, `var(${hint.token})`);
        }}
      >
        Use <code>{hint.token}</code>
      </button>
      <button type="button" className="icon" aria-label="Close" title="Close" onClick={() => hints.close(hint.props)}>
        ×
      </button>
    </p>
  );
}
