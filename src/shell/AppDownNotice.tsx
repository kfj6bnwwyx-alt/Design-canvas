import type { AlsoStatus, AppStatus } from '../shared/appStatus.ts';
import { AppMovedNotice } from './AppMovedNotice.tsx';
import { alsoRuns, alsoState } from './alsoText.ts';
import { notFollowedText } from './appMoved.ts';
import { useAppStatus } from './useAppStatus.ts';

/** The scripts started beside the app, one line each: what the canvas runs, what that runs, and how it's going. */
function AlsoScripts({ also }: { also: AlsoStatus[] }) {
  return also.map((a) => (
    <span className="app-down-output app-runs app-also" key={a.script}>
      Also <code>{a.command}</code>, {alsoState(a)}
      {alsoRuns(a) !== null && (
        <>
          . It runs <code>{alsoRuns(a)}</code>
        </>
      )}
      .
    </span>
  ));
}

function Starting({ status }: { status: AppStatus }) {
  return (
    <>
      <span>
        Starting <code>{status.command}</code>…
      </span>
      {status.output && <span className="app-down-output">{status.output}</span>}
      <AlsoScripts also={status.also} />
      {status.notFollowed && (
        <span className="app-down-output app-not-followed">{notFollowedText(status.notFollowed)}</span>
      )}
    </>
  );
}

function StartButton({ status, start }: { status: AppStatus; start: () => void }) {
  return (
    <button type="button" onClick={start} title={`In ${status.folder}`}>
      {status.failed ? (
        'Try again'
      ) : (
        <>
          Run <code>{status.command}</code> in {status.folder.split('/').pop()}
        </>
      )}
    </button>
  );
}

function NotRunning({ status, start, host }: { status: AppStatus; start: () => void; host: string }) {
  return (
    <>
      <span>{status.failed ? <code>{status.command}</code> : host}</span>
      <span>{status.failed ? 'stopped before the app came up.' : "isn't running."}</span>
      {status.failed && status.output && <span className="app-down-output">{status.output}</span>}
      {status.command ? (
        <StartButton status={status} start={start} />
      ) : (
        <span>Start it, and screens load by themselves.</span>
      )}
      {status.command && <AlsoScripts also={status.also} />}
      {status.command && status.runs && (
        <span className="app-down-output app-runs">
          It runs <code>{status.runs}</code>, the project's own code, outside any sandbox and without the tokens in your
          shell.
          {status.overriddenBy && (
            <>
              {' '}
              Its <code>{status.overriddenBy}</code> can change what really runs, so read that first.
            </>
          )}
        </span>
      )}
    </>
  );
}

/** The canvas's own server has stopped answering: nothing on the board loads or saves until it's started again. */
function CanvasGone() {
  return (
    <div className="app-down" role="alert">
      <span>The canvas isn't running, so screens and saves have stopped.</span>
      <span className="app-down-output app-not-followed">
        Start it again with <code>canvas</code> in the project's terminal, then reload this page.
      </span>
    </div>
  );
}

/** Shown over the canvas while the app isn't running; screens load by themselves once it is. */
export function AppDownNotice({ target }: { target: string | null }) {
  const { status, start, gone } = useAppStatus();
  if (gone) return <CanvasGone />;
  if (!status) return null;
  if (status.up)
    return status.shownFrom && status.moveId && target ? (
      <AppMovedNotice key={status.moveId} target={target} shownFrom={status.shownFrom} moveId={status.moveId} />
    ) : null;
  const host = target ? new URL(target).host : 'The app';
  return (
    <div className="app-down" role="status">
      {status.starting ? <Starting status={status} /> : <NotRunning status={status} start={start} host={host} />}
    </div>
  );
}
