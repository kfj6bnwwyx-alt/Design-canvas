import { useId, useState } from 'react';
import { ChevronIcon } from './icons.tsx';
import type { MenuSpot } from './menuSpot.ts';
import { matching, SEARCH_FROM } from './sizeTokens.ts';
import { ChoiceName, choiceTitle } from './TokenMenu.tsx';
import type { TokenChoice } from './tokenRows.ts';
import { type Scoped, scoped } from './tokenScope.ts';

interface RowsProps {
  rows: readonly TokenChoice[];
  current?: string;
  pick: (name: string) => void;
}

function Rows({ rows, current, pick }: RowsProps) {
  return rows.map(({ name, value, part }) => (
    <button
      type="button"
      key={name}
      role="menuitemradio"
      aria-checked={name === current}
      title={choiceTitle({ name, value, part })}
      onClick={() => pick(name)}
    >
      <ChoiceName name={name} part={part} />
      <span className="token-size">{value}</span>
      <span className="token-tick">{name === current ? '✓' : ''}</span>
    </button>
  ));
}

type GroupsProps = { groups: Scoped; others: boolean; setOthers: (open: boolean) => void } & Omit<RowsProps, 'rows'>;

/** The tokens named for the field under a heading, and the rest behind a row that opens them. */
function Groups({ groups, others, setOthers, current, pick }: GroupsProps) {
  const heading = useId();
  return (
    <>
      <div role="group" aria-labelledby={heading}>
        <p className="token-group" id={heading}>
          {groups.title}
        </p>
        <Rows rows={groups.fits} current={current} pick={pick} />
      </div>
      <button
        type="button"
        role="menuitem"
        className="token-others"
        aria-expanded={others}
        onClick={() => setOthers(!others)}
      >
        <ChevronIcon />
        <span className="token-others-words">{groups.otherTitle}</span>
        <span className="token-count">{groups.others.length}</span>
      </button>
      {others && (
        <div role="group" aria-label={groups.otherTitle}>
          <Rows rows={groups.others} current={current} pick={pick} />
        </div>
      )}
    </>
  );
}

interface Props {
  /** What the field is called, for the screen reader. */
  label: string;
  /** The CSS property the field sets, which says which tokens come first. */
  prop?: string;
  /** Smallest first. */
  options: readonly TokenChoice[];
  current?: string;
  spot: MenuSpot;
  pick: (name: string) => void;
  onNone?: () => void;
}

/** The open list of size tokens. It is here only while open, so the search and what is opened start afresh. */
export function SizeTokenList({ label, prop, options, current, spot, pick, onNone }: Props) {
  const [query, setQuery] = useState('');
  // Open from the start only when the field's own token is in there. Kept here, so a search leaves it as it was.
  const [others, setOthers] = useState(() => !!scoped(options, prop)?.others.some((c) => c.name === current));
  const searching = options.length > SEARCH_FROM;
  const rows = searching ? matching(options, query) : options;
  // A search looks through every token, as one list.
  const groups = query.trim() ? null : scoped(options, prop);
  return (
    <div className="menu token-choices size-choices" role="menu" aria-label={`${label} tokens`} style={spot}>
      {searching && (
        <input
          type="search"
          className="token-search"
          aria-label={`Search ${label.toLowerCase()} tokens`}
          placeholder="Search tokens"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {onNone && current && (
        <button type="button" role="menuitem" onClick={onNone}>
          <span className="token-name">No token</span>
        </button>
      )}
      {groups ? (
        <Groups groups={groups} others={others} setOthers={setOthers} current={current} pick={pick} />
      ) : (
        <Rows rows={rows} current={current} pick={pick} />
      )}
      {rows.length === 0 && <p className="token-none">No token matches</p>}
    </div>
  );
}
