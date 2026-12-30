import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef } from 'react';
import type { MakeForm, MatchRow, VariesRow } from './makeForm.ts';
import type { MakeApi } from './useMakeComponent.ts';
import './MakeComponentForm.css';

const WARNING = 'This changes several files, and the canvas can’t undo it. Commit your work first.';

/** A few of the values, for what a tick is about. */
const MOST_VALUES = 3;

function valuesText({ values, missing }: VariesRow): string {
  const some = values.slice(0, MOST_VALUES).join(', ');
  const rest = values.length > MOST_VALUES ? `, and ${values.length - MOST_VALUES} more` : '';
  return `${some}${rest}${missing ? '; not in every one' : ''}`;
}

function VariesList({
  varies,
  rows,
  onChange,
}: Pick<MakeForm, 'varies' | 'rows'> & { onChange: MakeForm['setVaries'] }) {
  const read = rows.filter((r) => r.isIn && r.read);
  const hasMore = read.some((r) => r.read?.more);
  const none = read.length > 1 ? 'Nothing: they are the same.' : 'Nothing found in it.';
  return (
    <fieldset>
      <legend>What varies</legend>
      {varies.length === 0 && <p className="make-note">{hasMore ? 'Nothing in what was read.' : none}</p>}
      <ul>
        {varies.map((v) => (
          <li key={v.key}>
            <label title={v.values.join('\n')}>
              <input type="checkbox" checked={v.on} onChange={(e) => onChange(v.key, e.target.checked)} />
              <code>{v.name}</code>
              <span className="make-values">{valuesText(v)}</span>
            </label>
          </li>
        ))}
      </ul>
      {hasMore && <p className="make-note">Too much is in it to read it all, so more may vary.</p>}
    </fieldset>
  );
}

function MatchList({ rows, onChange }: { rows: MatchRow[]; onChange: MakeForm['setRow'] }) {
  return (
    <ul className="make-matches">
      {rows.map((row) => (
        <li key={row.key}>
          <label title={`${row.label}\n${row.selector}`}>
            <input
              type="checkbox"
              checked={row.isIn}
              disabled={row.isOwn}
              onChange={(e) => onChange(row, e.target.checked)}
            />
            <span className="make-match">{row.label}</span>
            <span className="make-page">{row.isOwn ? 'selected' : row.page}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

/** Under the label of a one-off, or of what looks repeated. */
export function MakeButton({ make }: { make: Pick<MakeApi, 'open' | 'back'> }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (make.back.current) button.current?.focus();
    make.back.current = false;
  }, [make.back]);
  return (
    <p className="make-offer">
      <button ref={button} type="button" className="link-btn" onClick={make.open}>
        Make a component…
      </button>
    </p>
  );
}

/** What a component made of the selection and those like it is called and takes, and which of them it replaces. */
export function MakeComponentForm({ form }: { form: MakeForm }) {
  const { name, problem, uncertain, advice, instead, whyNot } = form;
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const ready = !!name && !problem && !whyNot && !form.sending;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready) form.send();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.nativeEvent.isComposing) return;
    // The board's Esc would let go of the selection too.
    e.preventDefault();
    e.stopPropagation();
    form.cancel();
  };
  return (
    <div role="dialog" aria-label="Make a component" className="make-form" tabIndex={-1} onKeyDown={onKeyDown}>
      <h2>Make a component</h2>
      {instead && (
        <div className="make-instead">
          <p>This looks like {instead}. Use it instead?</p>
          <button type="button" className="primary-btn" disabled={!!whyNot || form.sending} onClick={form.takeInstead}>
            Use {instead}
          </button>
        </div>
      )}
      <form onSubmit={submit}>
        <label className="make-label" htmlFor={id}>
          Name
        </label>
        <input
          ref={field}
          id={id}
          name="component"
          value={name}
          autoComplete="off"
          spellCheck={false}
          placeholder="OrderCard"
          aria-invalid={!!problem}
          aria-describedby={`${id}-said`}
          onChange={(e) => form.setName(e.target.value)}
        />
        <p id={`${id}-said`} className={problem ? 'make-problem' : 'make-note'} aria-live="polite">
          {problem ?? uncertain}
        </p>
        <VariesList varies={form.varies} rows={form.rows} onChange={form.setVaries} />
        <fieldset>
          <legend>Replace</legend>
          <MatchList rows={form.rows} onChange={form.setRow} />
          {[form.waiting, form.more, advice].filter(Boolean).map((said) => (
            <p key={said} className="make-note">
              {said}
            </p>
          ))}
        </fieldset>
        <p className="make-warning">{whyNot ?? WARNING}</p>
        <div className="make-actions">
          <button type="button" className="text-btn" onClick={form.cancel}>
            Cancel
          </button>
          <button type="submit" className="primary-btn" disabled={!ready}>
            Make component
          </button>
        </div>
      </form>
    </div>
  );
}
