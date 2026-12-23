import type { AlsoStatus } from '../shared/appStatus.ts';

/** What a script started beside the app is doing, in a few words; the last line it printed when it stopped with an error. */
export function alsoState(a: Pick<AlsoStatus, 'state' | 'output' | 'unheard' | 'port'>): string {
  switch (a.state) {
    case 'idle':
      return a.port ? `will start first, and the app waits for port ${a.port}` : 'will start first';
    case 'running':
      return a.unheard ? `running, ${lateText(a.port)}` : 'running';
    case 'ended':
      return a.unheard ? `ended, ${lateText(a.port)}` : 'ended';
    case 'failed':
      return a.output ? `stopped with an error: ${a.output}` : 'stopped with an error';
  }
}

const lateText = (port: number | undefined) =>
  port
    ? `though nothing had answered on port ${port} when the app started`
    : 'though it had not said where it was when the app started';

/** What it runs, for the person to read before saying go: the project's own code, from its package.json. */
export function alsoRuns(a: Pick<AlsoStatus, 'runs' | 'overriddenBy'>): string | null {
  if (a.runs === null) return null;
  return a.overriddenBy ? `${a.runs} (its ${a.overriddenBy} can change what really runs)` : a.runs;
}
