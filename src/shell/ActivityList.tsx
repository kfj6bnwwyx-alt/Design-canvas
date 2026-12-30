import { useId, useState } from 'react';
import { describeEvent } from '../shared/activity.ts';
import { samePage } from '../shared/paths.ts';
import { emptySays } from './activityView.ts';
import { Grabber } from './Grabber.tsx';
import { usePageName } from './pageName.ts';
import type { ActivityViewApi } from './useActivityView.ts';

interface Props {
  /** Open or collapsed, what is listed, what is new and what was cleared. */
  view: ActivityViewApi;
  /** The earlier events couldn't be loaded, so the list may be missing some. */
  failed?: boolean;
  /** The active screen's page, for "This page". */
  page: string;
}

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** The activity log, newest first: who sent, applied, verified, failed or withdrew each edit. */
export function ActivityList({ view, failed, page }: Props) {
  const { open, setOpen, shown: events, unseen, isCleared } = view;
  const [onlyPage, setOnlyPage] = useState(false);
  const nameOf = usePageName();
  const bodyId = useId();
  const shown = (onlyPage ? events.filter((e) => samePage(e.page, page)) : events).slice().reverse();
  const news = !open && unseen > 0;
  return (
    <section className={`activity${open ? ' is-open' : ''}`}>
      {open && <Grabber kind="activity" label="Resize the activity list" />}
      <div className="activity-head">
        <button
          type="button"
          className="activity-toggle"
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={news ? `Activity, ${unseen} new` : 'Activity'}
          onClick={() => setOpen(!open)}
        >
          <span className="activity-chevron" aria-hidden="true" />
          <span>Activity</span>
          {news && <span className="activity-new">{unseen}</span>}
        </button>
        {open && events.length > 0 && (
          <button
            type="button"
            className="link-btn activity-clear"
            onClick={view.clear}
            title="Hide what's listed here"
          >
            Clear
          </button>
        )}
      </div>
      <div className="activity-collapse" id={bodyId} inert={!open}>
        <div className="activity-inner">
          {events.length > 0 && <PageScope onlyPage={onlyPage} onChange={setOnlyPage} page={nameOf(page)} />}
          {failed && (
            <p className="comment-error" role="alert">
              Couldn't load the earlier activity. Trying again.
            </p>
          )}
          {isCleared && (
            <p className="activity-cleared">
              <span>Earlier activity is hidden.</span>
              <button type="button" className="link-btn" onClick={view.showEarlier}>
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
        </div>
      </div>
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
