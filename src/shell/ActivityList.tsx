import { useState } from 'react';
import { type ActivityEvent, describeEvent } from '../shared/activity.ts';
import { samePage } from '../shared/paths.ts';

interface Props {
  events: ActivityEvent[];
  /** The earlier events couldn't be loaded, so the list may be missing some. */
  failed?: boolean;
  /** The active screen's page, for "This page". */
  page: string;
}

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** The activity log, newest first: who sent, applied, verified, failed or withdrew each edit. */
export function ActivityList({ events, failed, page }: Props) {
  const [open, setOpen] = useState(false);
  const [onlyPage, setOnlyPage] = useState(false);
  const shown = (onlyPage ? events.filter((e) => samePage(e.page, page)) : events).slice().reverse();
  return (
    <section className="activity">
      <button type="button" className="activity-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>Activity</span>
        {events.length > 0 && <span className="count">{events.length}</span>}
      </button>
      {open && (
        <>
          <div className="scope" role="radiogroup" aria-label="Activity on">
            <button
              type="button"
              role="radio"
              aria-checked={!onlyPage}
              className={!onlyPage ? 'on' : ''}
              onClick={() => setOnlyPage(false)}
            >
              All pages
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={onlyPage}
              className={onlyPage ? 'on' : ''}
              onClick={() => setOnlyPage(true)}
            >
              {page}
            </button>
          </div>
          {failed && (
            <p className="comment-error" role="alert">
              Couldn't load the earlier activity. Trying again.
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
                      {e.variant ? ` · ${e.variant}` : ''} · {e.page}
                    </span>
                    {e.detail && <span className="activity-detail">{e.detail}</span>}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            !failed && <p className="hint activity-empty">Nothing yet: sending an edit starts the log.</p>
          )}
        </>
      )}
    </section>
  );
}
