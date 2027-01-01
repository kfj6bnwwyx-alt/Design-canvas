import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef } from 'react';
import { chosenRows, type MakeForm, type MatchRow, namesText, variesNotes } from './makeForm.ts';
import type { VariesRow } from './propChoices.ts';
import type { MakeApi } from './useMakeComponent.ts';
import type { KeyedVaries } from './whatVaries.ts';
import './MakeComponentForm.css';

const WARNING = 'This changes several files, and the canvas can’t undo it. Commit your work first.';

/** A few of the values, for what a tick is about. */
const MOST_VALUES = 3;

const standing = ({ missing, unpaired }: KeyedVaries): string =>
  missing ? 'not in every one' : unpaired ? 'not matched up' : '';

function valuesText(v: KeyedVaries): string {
  const { values } = v;
  const some = values.slice(0, MOST_VALUES).join(', ');
  const rest = values.length > MOST_VALUES ? `, and ${values.length - MOST_VALUES} more` : '';
  return [some + rest, standing(v)].filter(Boolean).join('; ');
}

/** One thing that varies: whether it's a prop, what that is called, and what it is among the matches. */
function VariesItem({
  v,
  onTick,
  onName,
}: {
  v: VariesRow;
  onTick: MakeForm['setVaries'];
  onName: MakeForm['setProp'];
}) {
  const id = useId();
  return (
    <li>
      <div className="make-prop">
        <input
          type="checkbox"
          checked={v.on}
          aria-labelledby={`${id}-values`}
          onChange={(e) => onTick(v.key, e.target.checked)}
        />
        <input
          type="text"
          name="prop"
          value={v.name}
          disabled={!v.on}
          autoComplete="off"
          spellCheck={false}
          aria-label={`Prop for ${v.values.slice(0, MOST_VALUES).join(', ')}`}
          aria-invalid={!!v.problem}
          aria-describedby={`${id}-said`}
          onChange={(e) => onName(v.key, e.target.value)}
        />
        <span id={`${id}-values`} className="make-values" title={[...v.values, standing(v)].filter(Boolean).join('\n')}>
          {valuesText(v)}
        </span>
      </div>
      <p id={`${id}-said`} className="make-problem">
        {v.problem}
      </p>
    </li>
  );
}

function VariesList({
  varies,
  looks,
  rows,
  setVaries,
  setProp,
}: Pick<MakeForm, 'varies' | 'looks' | 'rows' | 'setVaries' | 'setProp'>) {
  const read = chosenRows(rows).map((r) => r.read);
  return (
    <fieldset>
      <legend>What varies</legend>
      <ul>
        {varies.map((v) => (
          <VariesItem key={v.key} v={v} onTick={setVaries} onName={setProp} />
        ))}
      </ul>
      {variesNotes(read, varies).map((note) => (
        <p key={note} className="make-note">
          {note}
        </p>
      ))}
      {looks.length > 0 && (
        <p className="make-note" title={looks.map((l) => l.line).join('\n')}>
          Their look differs, which Claude is told to keep: {looks.map((l) => l.of).join(', ')}.
        </p>
      )}
    </fieldset>
  );
}

/** Where a match is, or why it is out of the ordinary. */
function whereOf({ isOwn, isOver, made, page }: MatchRow): string {
  if (isOwn) return 'selected';
  if (made) return `already ${made}`;
  return isOver ? 'too many' : page;
}

function MatchList({ rows, onChange }: { rows: MatchRow[]; onChange: MakeForm['setRow'] }) {
  return (
    <ul className="make-matches">
      {rows.map((row) => (
        <li key={row.key}>
          <label title={`${row.label}\n${row.page}\n${row.selector}`}>
            <input
              type="checkbox"
              checked={row.isIn && !row.isOver}
              disabled={row.isOwn || row.isOver}
              onChange={(e) => onChange(row, e.target.checked)}
            />
            <span className="make-match">{row.label}</span>
            <span className="make-page">{whereOf(row)}</span>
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
  const { name, problem, uncertain, advice, instead, whyNot, missing } = form;
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const names = namesText(form.varies);
  const ready = !!name && !problem && !names && !whyNot && !missing && !form.sending;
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
          <p>This changes your code, and the canvas can’t undo it. Commit your work first.</p>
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
        <VariesList {...form} />
        <fieldset>
          <legend>Replace</legend>
          <MatchList rows={form.rows} onChange={form.setRow} />
          {[form.more, advice].filter(Boolean).map((said) => (
            <p key={said} className="make-note">
              {said}
            </p>
          ))}
        </fieldset>
        <p className="make-warning">{whyNot ?? WARNING}</p>
        {/* One region that stays, so that what comes into it is read out. */}
        <div className="make-left-out" aria-live="polite">
          {[names, missing, form.unanswered].filter(Boolean).map((said) => (
            <p key={said}>{said}</p>
          ))}
        </div>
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
