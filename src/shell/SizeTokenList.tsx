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
  return rows.map(({ name, value, part, pointsAt, elsewhere }) => (
    <button
      type="button"
      key={name}
      role="menuitemradio"
      aria-checked={name === current}
      title={choiceTitle({ name, value, part, pointsAt, elsewhere })}
      onClick={() => pick(name)}
    >
      <ChoiceName name={name} part={part} pointsAt={pointsAt} elsewhere={elsewhere} />
      <span className="token-size">{value}</span>
      <span className="token-tick">{name === current ? '✓' : ''}</span>
    </button>
  ));
}

type ListProps = Omit<RowsProps, 'rows'>;

interface FoldProps extends ListProps {
  title: string;
  rows: readonly TokenChoice[];
}

/** A group behind a row that opens it, open from the start only when the field's own token is in it. */
function Fold({ title, rows, open, toggle, current, pick }: FoldProps & { open: boolean; toggle: () => void }) {
  if (!rows.length) return null;
  return (
    <>
      <button type="button" role="menuitem" className="token-others" aria-expanded={open} onClick={toggle}>
        <ChevronIcon />
        <span className="token-others-words">{title}</span>
        <span className="token-count">{rows.length}</span>
      </button>
      {open && (
        <div role="group" aria-label={title}>
          <Rows rows={rows} current={current} pick={pick} />
        </div>
      )}
    </>
  );
}

const RAW = 'Used by other tokens';

/** Which closed groups are open. Held by the list, so a search leaves them as they were. */
function useFolds(options: readonly TokenChoice[], prop: string | undefined, current: string | undefined) {
  const [open, setOpen] = useState(() => {
    const groups = scoped(options, prop);
    const holds = (rows: readonly TokenChoice[] | undefined) => !!rows?.some((c) => c.name === current);
    return { raw: holds(groups?.raw), others: holds(groups?.others) };
  });
  const toggle = (which: keyof typeof open) => () => setOpen((o) => ({ ...o, [which]: !o[which] }));
  return { open, toggle };
}

/** The tokens named for the field under a heading, and the raw values and the rest behind rows that open them. */
function Groups({ groups, folds, current, pick }: { groups: Scoped; folds: ReturnType<typeof useFolds> } & ListProps) {
  const heading = useId();
  const { open, toggle } = folds;
  const shared = { current, pick };
  return (
    <>
      <div role="group" aria-labelledby={heading}>
        <p className="token-group" id={heading}>
          {groups.title}
        </p>
        <Rows rows={groups.fits} {...shared} />
      </div>
      <Fold title={RAW} rows={groups.raw} open={open.raw} toggle={toggle('raw')} {...shared} />
      <Fold title={groups.otherTitle} rows={groups.others} open={open.others} toggle={toggle('others')} {...shared} />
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
  const folds = useFolds(options, prop, current);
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
        <Groups groups={groups} folds={folds} current={current} pick={pick} />
      ) : (
        <Rows rows={rows} current={current} pick={pick} />
      )}
      {rows.length === 0 && <p className="token-none">No token matches</p>}
    </div>
  );
}
