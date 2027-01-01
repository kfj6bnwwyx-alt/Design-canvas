import { useEffect, useRef, useState } from 'react';
import type { FileValue } from '../shared/context.ts';
import { FileValues } from './FileValues.tsx';
import { searchValues } from './fileValueRows.ts';
import { PlusIcon, ReloadIcon, ResetIcon } from './icons.tsx';
import { NewTokenForm } from './NewTokenForm.tsx';
import type { NewTokens } from './newTokenContext.ts';
import { PartTokens } from './PartTokens.tsx';
import { searchParts } from './partRows.ts';
import { TokenValue } from './TokenFields.tsx';
import { TokenLink } from './TokenLink.tsx';
import { TokenPointer } from './TokenPointer.tsx';
import { TokenScope } from './TokenScope.tsx';
import { takeTokenJump } from './tokenJump.ts';
import { isRaw } from './tokenLayers.ts';
import { linkChoices, offersLink } from './tokenLinks.ts';
import { followsNote, groupRows, omittedNotice, searchRows, type TokenRow, unreadableNotice } from './tokenRows.ts';
import type { TokensApi } from './useTokens.ts';

type Props = Pick<
  TokensApi,
  'rows' | 'omitted' | 'unreadable' | 'parts' | 'loaded' | 'refresh' | 'set' | 'reset' | 'follow'
> &
  NewTokens & {
    /** The panel it is in shows: in a closed one the page is not followed. */
    onScreen: boolean;
    /** What the project's files set where the page has no custom property. */
    fileValues: readonly FileValue[];
  };

/** What the panel says when the page declares nothing it can change. */
const noTokens = (parts: number): string =>
  parts > 0 ? 'This page declares no tokens on its root or body.' : 'This page declares no tokens.';

/**
 * A page with no colour token still has the heading, for the way to add one, and so does a search that matches none
 * while the form under it is open.
 */
function withColours(groups: ReturnType<typeof groupRows>, rows: readonly TokenRow[], adding: boolean) {
  const none = rows.every((r) => r.group !== 'colors');
  if (groups.some((g) => g.group === 'colors') || !(none || adding)) return groups;
  return [{ group: 'colors' as const, label: 'Colours', rows: [], raw: [] }, ...groups];
}

interface HeadProps {
  label: string;
  tokens: NewTokens;
  loaded: boolean;
  /** Whether the form is open: the panel's to hold, since a search can take the heading's rows away. */
  adding: boolean;
  setAdding: (adding: boolean) => void;
}

/** The colours' heading with its +, and the form for a new token under it. */
function ColoursHead({ label, tokens, loaded, adding, setAdding }: HeadProps) {
  const plus = useRef<HTMLButtonElement>(null);
  const close = () => {
    plus.current?.focus({ preventScroll: true });
    setAdding(false);
  };
  return (
    <>
      <div className="tokens-group-head">
        <h4 className="tokens-group">{label}</h4>
        {loaded && (
          <button
            ref={plus}
            type="button"
            className="icon"
            title="New colour token"
            aria-label="New colour token"
            aria-expanded={adding}
            onClick={() => setAdding(!adding)}
          >
            <PlusIcon />
          </button>
        )}
      </div>
      {adding && <NewTokenForm tokens={tokens} onClose={close} />}
    </>
  );
}

const rowClass = ({ added, edited }: TokenRow): string | undefined =>
  [edited && 'is-edited', added && 'is-added'].filter(Boolean).join(' ') || undefined;

/** The token's name, with `New` beside one the board added. */
function RowName({ row: { name, added } }: { row: TokenRow }) {
  const named = (
    <span className="token-name" title={name}>
      {name}
    </span>
  );
  if (!added) return named;
  return (
    <span className="token-title">
      {named}
      <span className="token-new">New</span>
    </span>
  );
}

/** What Remove takes with an added token: the fields given it, and the tokens pointed at it. */
function removes(fields: number, tokens: number): string {
  const what = [counted(fields, 'field'), counted(tokens, 'token')].filter(Boolean);
  if (!what.length) return 'Remove';
  return `Remove, and put back ${what.join(' and ')} that ${fields + tokens === 1 ? 'uses' : 'use'} it`;
}

function counted(n: number, what: string): string {
  if (n === 0) return '';
  return n === 1 ? `the ${what}` : `the ${n} ${what}s`;
}

/** An added token that is in the project now has nothing to go back to. */
function resetTitle({ original }: TokenRow, can: boolean): string {
  if (can) return `Back to ${original}`;
  return original === '' ? 'Added' : 'Not changed';
}

/** A token the board added is removed, with what was given it; any other goes back to what the page has. */
function RowUndo({ row, reset }: { row: TokenRow; reset: (name: string) => void }) {
  const { name, uses = 0, pointedBy = 0 } = row;
  if (row.added) {
    return (
      <button
        type="button"
        className="token-reset token-remove"
        onClick={() => reset(name)}
        title={removes(uses, pointedBy)}
        aria-label={`Remove ${name}`}
      >
        Remove
      </button>
    );
  }
  // A token that was added has nothing to go back to, once it is in the project.
  const can = row.edited && row.original !== '';
  return (
    <button
      type="button"
      className="icon token-reset"
      onClick={() => reset(name)}
      disabled={!can}
      title={resetTitle(row, can)}
      aria-label={`Reset ${name}`}
    >
      <ResetIcon />
    </button>
  );
}

interface ListProps extends Pick<Props, 'set' | 'reset'> {
  rows: readonly TokenRow[];
  /** Every token listed, which a row may point at or be pointed at another of. */
  all: readonly TokenRow[];
  names: ReadonlySet<string>;
  onGo: (name: string) => void;
}

/** How many point at a raw value, with their names. */
function Users({ usedBy }: Pick<TokenRow, 'usedBy'>) {
  if (!usedBy?.length) return null;
  return (
    <span className="token-users" title={usedBy.join(', ')}>
      Used by {usedBy.length}
    </span>
  );
}

function TokenList({ rows, all, names, set, reset, onGo }: ListProps) {
  if (!rows.length) return null;
  return (
    <ul className="token-list">
      {rows.map((row) => (
        <li key={row.name} className={rowClass(row)} data-token={row.name}>
          <RowName row={row} />
          {isRaw(row) && <Users usedBy={row.usedBy} />}
          <TokenScope row={row} />
          <TokenValue row={row} onChange={(value) => set(row.name, value)} />
          <RowUndo row={row} reset={reset} />
          {offersLink(row) && (
            <TokenLink row={row} choices={linkChoices(row, all)} onChange={(value) => set(row.name, value)} />
          )}
          {row.pointsAt ? (
            <TokenPointer
              row={{ ...row, pointsAt: row.pointsAt }}
              listed={names.has(row.pointsAt)}
              onChange={(value) => set(row.name, value)}
              onGo={onGo}
            />
          ) : (
            row.follows &&
            !row.edited && (
              <span className="token-follows" title={followsNote(row.follows)}>
                {row.follows}
              </span>
            )
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * The design tokens of the page, in the panel while nothing is chosen: each custom property the page declares on its
 * root, as a colour, a size or text, with a search. A change shows in every screen at once and is kept as an edit.
 */
export function TokensPanel({
  rows,
  omitted,
  unreadable,
  parts,
  loaded,
  refresh,
  set,
  reset,
  follow,
  fileValues,
  onScreen,
  add,
  home,
  taken,
}: Props) {
  const [query, setQuery] = useState('');
  // While the list shows, a page that changes its own theme is read again (`follow-root`).
  // What changed while the panel was off screen is read as it comes back.
  const missed = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: following starts as the list shows and ends as it goes
  useEffect(() => {
    if (!onScreen) {
      missed.current = true;
      return;
    }
    if (missed.current) refresh();
    return follow();
  }, [onScreen]);
  const [going, setGoing] = useState<string | null>(null);
  const list = useRef<HTMLElement>(null);
  // To the row of the token another points at: the search is cleared if it hides it, then its field takes the focus.
  useEffect(() => {
    if (going === null) return;
    const item = Array.from(list.current?.querySelectorAll<HTMLElement>('li[data-token]') ?? []).find(
      (li) => li.dataset.token === going,
    );
    item?.scrollIntoView({ block: 'nearest' });
    item?.querySelector<HTMLElement>('input, button:not(.token-reset)')?.focus();
    if (item) setGoing(null);
  }, [going]);
  const goTo = (name: string) => {
    setQuery('');
    setGoing(name);
  };
  // Asked for from a component's page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: taken as the list is drawn
  useEffect(() => {
    const name = takeTokenJump();
    if (name) goTo(name);
  }, []);
  const names = new Set(rows.map((r) => r.name));
  const found = searchRows(rows, query);
  const [adding, setAdding] = useState(false);
  const groups = loaded ? withColours(groupRows(found), rows, adding) : groupRows(found);
  const count = rows.length + parts.list.length + fileValues.length;
  const matches = found.length + searchParts(parts.list, query).length + searchValues(fileValues, query).length;
  const shared = { all: rows, names, set, reset, onGo: goTo };
  return (
    <section className="tokens" aria-label="Design tokens" ref={list}>
      <header className="tokens-head">
        <h3>Tokens {rows.length > 0 && <span className="count">{rows.length}</span>}</h3>
        <button
          type="button"
          className="icon"
          onClick={refresh}
          title="Read the page’s tokens again"
          aria-label="Refresh tokens"
        >
          <ReloadIcon />
        </button>
      </header>
      {count > 0 && (
        <input
          type="search"
          className="tokens-search"
          placeholder="Search tokens"
          aria-label="Search tokens"
          spellCheck={false}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {rows.length > 0 && (
        <p className="tokens-note">
          A change shows in every screen. A token a theme sets again is edited for the theme that is showing.
        </p>
      )}
      {omitted > 0 && <p className="tokens-note tokens-omitted">{omittedNotice(omitted)}</p>}
      {unreadable.length > 0 && <p className="tokens-note tokens-unreadable">{unreadableNotice(unreadable)}</p>}
      {!loaded && <p className="tokens-empty">Reading the page…</p>}
      {loaded && rows.length === 0 && <p className="tokens-empty">{noTokens(parts.list.length)}</p>}
      {count > 0 && matches === 0 && <p className="tokens-empty">No tokens match “{query.trim()}”.</p>}
      {groups.map((g) => (
        <section key={g.group} aria-label={g.label}>
          {g.group === 'colors' ? (
            <ColoursHead
              label={g.label}
              tokens={{ add, home, taken }}
              loaded={loaded}
              adding={adding}
              setAdding={setAdding}
            />
          ) : (
            <h4 className="tokens-group">{g.label}</h4>
          )}
          <TokenList rows={g.rows} {...shared} />
          {g.raw.length > 0 && (
            <>
              <h5 className="tokens-raw">Used by other tokens</h5>
              <TokenList rows={g.raw} {...shared} />
            </>
          )}
        </section>
      ))}
      <PartTokens parts={parts} query={query} />
      <FileValues values={fileValues} query={query} />
    </section>
  );
}
