import { useAppStatus } from './useAppStatus.ts';

/** Shown over the canvas while the app isn't running; screens load by themselves once it is. */
export function AppDownNotice({ target }: { target: string | null }) {
  const { status, start } = useAppStatus();
  if (!status || status.up) return null;
  const host = target ? new URL(target).host : 'The app';
  return (
    <div className="app-down" role="status">
      {status.starting ? (
        <>
          <span>
            Starting <code>{status.command}</code>…
          </span>
          {status.output && <span className="app-down-output">{status.output}</span>}
        </>
      ) : (
        <>
          <span>{status.failed ? <code>{status.command}</code> : host}</span>
          <span>{status.failed ? 'stopped before the app came up.' : "isn't running."}</span>
          {status.failed && status.output && <span className="app-down-output">{status.output}</span>}
          {status.command ? (
            <button type="button" onClick={start} title={`In ${status.folder}`}>
              {status.failed ? (
                'Try again'
              ) : (
                <>
                  Run <code>{status.command}</code> in {status.folder.split('/').pop()}
                </>
              )}
            </button>
          ) : (
            <span>Start it, and screens load by themselves.</span>
          )}
          {status.command && status.runs && (
            <span className="app-down-output">
              It runs <code>{status.runs}</code>, the project's own code, outside any sandbox and without the tokens in
              your shell.
            </span>
          )}
        </>
      )}
    </div>
  );
}
