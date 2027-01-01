import { lostTokens } from '../model/cornerTokens.ts';
import { type SendState, sendState } from '../model/editSending.ts';
import type { TrackedEdit } from '../model/edits.ts';
import { changeKey } from '../model/edits.ts';
import type { Said } from '../model/goneSay.ts';
import { holdLabel } from '../model/staleEdits.ts';
import { type TakenBackNote, takenBackText } from '../model/takenBack.ts';
import type { Change, Edit } from '../shared/edit.ts';
import type { EditHold } from '../shared/editHolds.ts';
import type { StyleProp } from '../shared/protocol.ts';
import { useAgentName } from './agentName.ts';
import { DetachedNote } from './DetachedNote.tsx';
import { DirectNote, WrittenNote } from './DirectNote.tsx';
import { WAITING_FOR_DEPLOY, WAITS_FOR_DEPLOY } from './deployWait.ts';
import { type DirectRow, writtenFailure } from './directSwaps.ts';
import { GoneNotice } from './GoneNotice.tsx';
import { CloseIcon } from './icons.tsx';
import { elementLabel, tagOf } from './names.ts';
import type { RouteNotes } from './routeSay.ts';
import { StaleNotice } from './StaleNotice.tsx';
import type { CssScale } from './scaleCore.ts';
import { replacesLabel } from './tokenField.ts';
import type { ReanchorApi } from './useReanchor.ts';
import { overriddenLabel, passingLabel, passingWarning } from './variantOverride.ts';

const STATE_LABEL: Record<SendState, string> = {
  unsent: 'Not sent',
  changed: 'Changed since sent',
  pending: 'Waiting',
  applied: 'Applied, checking…',
  verified: 'Verified',
  failed: 'Failed',
};

function ChangeRow({
  change: c,
  scaleName,
  ofToken,
  passing,
  added,
  lost,
}: {
  change: Change;
  /** The token or tokens the value takes the place of. */
  lost?: string;
  scaleName: string;
  /** The edit is a token's: its row names the token already, so the change says only what it went from and to. */
  ofToken?: boolean;
  /** The edit adds its token: there is no value it went from. */
  added?: boolean;
  /** The class that sets the prop only under the pointer, the focus or a press (`hover:p-6`). */
  passing?: string | null;
}) {
  // A value that was a token's and is now none's is warned about, as one off the scale is.
  return (
    <li className={c.offScale || lost || c.overriddenBy || passing ? 'is-off-scale' : undefined}>
      {!ofToken && (
        <span className="prop" title={c.media}>
          {c.prop}
          {c.breakpoint && <span className="bp">{c.breakpoint}</span>}
        </span>
      )}
      {/* A long class name is cut short on screen; its text stays whole for assistive tech, and the title says it. */}
      {added ? (
        <span className="vals is-token is-added" title={c.to}>
          New: <span className="to">{c.to}</span>
        </span>
      ) : (
        <span className={ofToken ? 'vals is-token' : 'vals'} title={`${c.from} → ${c.to}`}>
          <span className="from" title={c.fromToken && c.from}>
            {c.fromToken ?? c.from}
          </span>{' '}
          <span className="to" title={c.token}>
            {c.to}
          </span>
        </span>
      )}
      {lost && (
        <span className="off-scale" title="Sent as a plain value. Choose a token in its field to keep using one.">
          {replacesLabel(lost)}
        </span>
      )}
      {c.overriddenBy && (
        <span
          className="off-scale"
          title="Sent as a change to the base class, which the page doesn't show at the width it was made at. Claude is told."
        >
          {overriddenLabel(c.overriddenBy)}
        </span>
      )}
      {passing && (
        <span className="off-scale" title={passingWarning(passing)}>
          {passingLabel(passing)}
        </span>
      )}
      {c.offScale && (
        <span className="off-scale" title="Sent as an arbitrary value. Step with ↑/↓ to snap onto the scale.">
          Off the {scaleName} scale
        </span>
      )}
    </li>
  );
}

interface EditRowProps {
  tracked: TrackedEdit;
  selected: boolean;
  /** The edit as the server holds it. */
  sent: Edit | undefined;
  /** Who has it, while it waits. */
  hold?: EditHold;
  /** Undo took this sent edit back, or couldn't. */
  takenBack?: TakenBackNote;
  /** It has waited too long for the agent. */
  stale: boolean;
  now: number;
  held: boolean;
  variant: string | undefined;
  detached: boolean;
  reanchor: ReanchorApi;
  /** Why an applied edit waits to be checked: a token no page declares, a change a variant's class shadows everywhere, a site not deployed yet. */
  uncheckable: string | null;
  /** The param route its element is on, and what of it shows on the route's other addresses. */
  route?: RouteNotes | null;
  /** How far a change to a component goes, a sentence each. */
  reach?: string[];
  /** What it would be written to looks made by a build. */
  generated?: string | null;
  /** What it says of having the canvas write it. */
  direct: DirectRow | null;
  onApply: (t: TrackedEdit) => void;
  scaleName: string;
  /** The project's scale, asked which of the element's classes set a changed prop only in passing. */
  scale?: CssScale;
  onSelect: (t: TrackedEdit) => void;
  onRemove: (t: TrackedEdit) => void;
  onOpenThread: (id: string) => void;
  onResend: (id: string) => void;
  onWithdraw: (id: string) => void;
  /** The element is gone: ask the person, and take the answer. */
  onSay?: (said: Said) => void;
}

const ReachNotes = ({ said = [] }: { said?: string[] }) =>
  said.map((s) => (
    <p key={s} className="edit-route">
      {s}
    </p>
  ));

/** Why it waits to be checked, and whether a build would overwrite what it changes. */
function Warnings({ uncheckable, generated }: { uncheckable: string | null; generated?: string | null }) {
  return (
    <>
      {uncheckable && <p className="edit-unchecked">{uncheckable}</p>}
      {generated && <p className="edit-generated">{generated}</p>}
    </>
  );
}

/** What undo left to say of the edit: the code still has a change, or Claude had it. */
function UndoNotes({ putBack, takenBack }: { putBack?: boolean; takenBack?: TakenBackNote }) {
  const agent = useAgentName();
  return (
    <>
      {putBack && (
        <p className="edit-put-back">Undone here, but the code still has the change. Send this to put it back.</p>
      )}
      {takenBack && <p className="edit-taken-back">{takenBackText(takenBack, agent, false)}</p>}
    </>
  );
}

/** An edit by name: a token's own, else its element's text, else its tag and first class (names.ts, as the Design header gives it). */
export const editName = (e: Edit): string =>
  e.token
    ? e.token.selector
      ? `${e.token.name} in ${e.token.selector}`
      : e.token.name
    : elementLabel(e.element.text, tagOf(e.element.html), e.element.classes);

/** Where a new token is to go: the canvas's guess at a file, which Claude may better. */
const toAddTo = (files: string[] | undefined): string =>
  files?.length ? `Suggested: ${files.join(', ')}` : 'To add to the project';

/** What the name's tooltip says: where to find the element in the source, or where the token is declared. */
const editWhere = (e: Edit): string =>
  e.token?.added
    ? toAddTo(e.token.declaredIn)
    : e.token
      ? e.token.selector
        ? `The declaration under ${e.token.selector}`
        : e.token.declaredIn?.length
          ? `Declared in ${e.token.declaredIn.join(', ')}`
          : 'A design token'
      : e.element.selector;

function labelOf(
  t: TrackedEdit,
  state: SendState,
  held: boolean | undefined,
  hold: EditHold | undefined,
  agent: string,
): string {
  if (t.notChosen) return 'Not chosen';
  if (held && (state === 'unsent' || state === 'changed'))
    return 'Pick a version: select a screen, then Send this version';
  if (state !== 'pending') return STATE_LABEL[state];
  return hold ? holdLabel(hold, agent) : `Waiting for ${agent}`;
}

/** Failed: why. Applied or verified: what Claude says it changed (file:line), or what the person said. */
function stateWords(state: SendState, sent: Edit | undefined): string | undefined {
  if (state === 'failed') return sent?.reason;
  if (state === 'verified') return sent?.reason ?? sent?.note;
  return state === 'applied' ? sent?.note : undefined;
}

/** Where an edit stands, and what there is to say of it. */
function StateLine(o: { state: SendState; notChosen?: boolean; label: string; sent: Edit | undefined }) {
  const { state, notChosen, label, sent } = o;
  const failure = state === 'failed' && !notChosen ? writtenFailure(sent) : null;
  if (failure) return <WrittenNote failure={failure} />;
  const reason = stateWords(state, sent);
  return (
    <p className={`edit-state is-${notChosen ? 'not-chosen' : state}`} title={reason}>
      {label}
      {reason && <span className="edit-reason">: {reason}</span>}
    </p>
  );
}

/** An edit in the list: its element, its changes and where it stands. */
export function EditRow({
  tracked: t,
  selected,
  sent,
  hold,
  stale,
  now,
  held,
  variant,
  detached,
  reanchor,
  uncheckable,
  route,
  reach,
  generated,
  direct,
  scaleName,
  scale,
  takenBack,
  onSay,
  ...on
}: EditRowProps) {
  const agent = useAgentName();
  const state = sendState(t, sent);
  const label = uncheckable === WAITS_FOR_DEPLOY ? WAITING_FOR_DEPLOY : labelOf(t, state, held, hold, agent);
  return (
    <li className={selected ? 'is-selected' : undefined}>
      <div className="edit-head">
        <button
          type="button"
          className="edit-target"
          // A token isn't anywhere on a screen to go to.
          onClick={t.edit.token ? undefined : () => on.onSelect(t)}
          // The path is for finding it in the source; the name is what tells one edit from the next.
          title={editWhere(t.edit)}
        >
          {variant && <span className="edit-variant">{variant}</span>}
          <span className="edit-name">{editName(t.edit)}</span>
        </button>
        <button
          type="button"
          className="icon"
          onClick={() => on.onRemove(t)}
          title="Discard edit"
          aria-label="Discard edit"
        >
          <CloseIcon />
        </button>
      </div>
      {route && <p className="edit-route">{route.made}</p>}
      <ReachNotes said={reach} />
      <ul className="changes">
        {t.edit.changes.map((c) => (
          <ChangeRow
            key={c.prop + (c.media ?? '')}
            change={c}
            lost={lostTokens(c, t.values[changeKey(c.prop, c.media)])}
            scaleName={scaleName}
            ofToken={!!t.edit.token}
            added={t.edit.token?.added}
            passing={t.edit.element && scale?.passing?.(c.prop as StyleProp, t.edit.element.classes)}
          />
        ))}
      </ul>
      {t.edit.thread && (
        <button
          type="button"
          className="link-btn edit-thread"
          onClick={() => t.edit.thread && on.onOpenThread(t.edit.thread)}
          title={`${agent} suggested this for a comment. The thread resolves once it's verified.`}
        >
          From a comment
        </button>
      )}
      {detached && t.edit.element && <DetachedNote key={t.elementId} tracked={t} reanchor={reanchor} />}
      <UndoNotes putBack={t.putBack && state !== 'applied' && state !== 'verified'} takenBack={takenBack} />
      {route?.others.map((note) => (
        <p key={note} className="edit-route">
          {note}
        </p>
      ))}
      <Warnings uncheckable={uncheckable} generated={generated} />
      {onSay && <GoneNotice onSay={onSay} />}
      {stale && sent && <StaleNotice edit={sent} now={now} onResend={on.onResend} onWithdraw={on.onWithdraw} />}
      <DirectNote row={direct} onApply={() => on.onApply(t)} />
      <StateLine state={state} notChosen={t.notChosen} label={label} sent={sent} />
    </li>
  );
}
