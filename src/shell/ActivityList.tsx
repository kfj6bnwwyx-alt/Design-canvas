import type { KeyboardEvent, MouseEvent } from 'react';
import { describeEvent } from '../shared/activity.ts';
import { samePage } from '../shared/paths.ts';
import { emptySays } from './activityView.ts';
import { ClockIcon } from './icons.tsx';
import { usePageName } from './pageName.ts';
import { restOn, turnAndFocus } from './panelFocus.ts';
import type { ActivityViewApi } from './useActivityView.ts';

interface Props {
  /** What is listed, which tab is chosen and what was cleared. */
  view: ActivityViewApi;
  /** The earlier events couldn't be loaded, so the list may be missing some. */
  failed?: boolean;
  /** The active screen's page, for "This page". */
  page: string;
}

/** The most the button's badge counts; its name keeps the number. */
const BADGE_MOST = 99;

/** Esc on the list or its button goes back to the conversation, and is not the board's too. */
function backOnEscape(e: KeyboardEvent, view: ActivityViewApi) {
  if (e.key !== 'Escape' || !view.open) return;
  e.preventDefault();
  e.stopPropagation();
  turnAndFocus(() => view.setOpen(false), '.activity-toggle');
}

/** The button in the panel's header that shows the list in place of the conversation, counting what is new. */
export function ActivityButton({
  view,
  name,
  waiting,
}: {
  view: ActivityViewApi;
  /** The agent's. */
  name: string;
  /** A yes or an answer is waited for in the conversation, which the list must not cover. */
  waiting: boolean;
}) {
  const news = !view.open && view.unseen > 0;
  const label = news ? `Activity, ${view.unseen} new` : 'Activity';
  return (
    <button
      type="button"
      className="icon activity-toggle"
      aria-pressed={view.open}
      aria-label={label}
      title={waiting ? `Answer ${name} first` : 'Activity'}
      disabled={waiting}
      onClick={() => view.setOpen(!view.open)}
      onKeyDown={(e) => backOnEscape(e, view)}
    >
      <ClockIcon />
      {news && <span className="activity-new">{view.unseen > BADGE_MOST ? `${BADGE_MOST}+` : view.unseen}</span>}
    </button>
  );
}

/**
 * A press on a row or a bare part would leave the focus on the body, where Esc and ⌫ are the board's: the list takes it
 * instead. A button in the list that was pressed has it already.
 */
function restInList(e: MouseEvent<HTMLElement>) {
  if (!e.currentTarget.contains(document.activeElement)) restOn(e.currentTarget, false);
}

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** The activity log, newest first: who sent, applied, verified, failed or withdrew each edit. */
export function ActivityList({ view, failed, page }: Props) {
  const { shown: events, onlyPage, isCleared } = view;
  const nameOf = usePageName();
  const shown = (onlyPage ? events.filter((e) => samePage(e.page, page)) : events).slice().reverse();
  return (
    <section className="activity" aria-label="Activity" onKeyDown={(e) => backOnEscape(e, view)} onClick={restInList}>
      <div className="activity-head">
        <h3>Activity</h3>
        {events.length > 0 && (
          <button
            type="button"
            className="link-btn activity-clear"
            onClick={() => turnAndFocus(view.clear, '.activity')}
            title="Hide what's listed here"
          >
            Clear
          </button>
        )}
      </div>
      {events.length > 0 && <PageScope onlyPage={onlyPage} onChange={view.setOnlyPage} page={nameOf(page)} />}
      {failed && (
        <p className="comment-error" role="alert">
          Couldn't load the earlier activity. Trying again.
        </p>
      )}
      {isCleared && (
        <p className="activity-cleared">
          <span>Earlier activity is hidden.</span>
          <button type="button" className="link-btn" onClick={() => turnAndFocus(view.showEarlier, '.activity')}>
            Show earlier
          </button>
        </p>
      )}
      {shown.length ? (
        <ol className="activity-list">
          {shown.map((e) => (
            <li
              key={`${e.at}-${e.edit ?? e.thread ?? e.screen}-${e.event}`}
              className={`is-${e.event}`}
              title={e.detail}
            >
              <span className="activity-time">{time(e.at)}</span>
              <span className="activity-what">
                {describeEvent(e)}
                <span className="activity-where">
                  {e.text || e.selector}
                  {e.variant ? ` · ${e.variant}` : ''} · {nameOf(e.page)}
                </span>
                {e.detail && <span className="activity-detail">{e.detail}</span>}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        !failed && <p className="hint activity-empty">{emptySays(onlyPage && events.length > 0, isCleared)}</p>
      )}
    </section>
  );
}

/** Whether the list is of every page's events or the active screen's, whose name is the second tab's title. */
function PageScope({
  onlyPage,
  onChange,
  page,
}: {
  onlyPage: boolean;
  onChange: (onlyPage: boolean) => void;
  page: string;
}) {
  return (
    <div className="scope" role="radiogroup" aria-label="Activity on">
      <button
        type="button"
        role="radio"
        aria-checked={!onlyPage}
        className={!onlyPage ? 'on' : ''}
        onClick={() => onChange(false)}
      >
        All pages
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={onlyPage}
        className={onlyPage ? 'on' : ''}
        onClick={() => onChange(true)}
        title={page}
      >
        This page
      </button>
    </div>
  );
}
