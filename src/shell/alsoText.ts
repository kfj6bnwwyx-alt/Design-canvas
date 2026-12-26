import type { AlsoStatus } from '../shared/appStatus.ts';

type Waited = Pick<AlsoStatus, 'port' | 'path'>;

/** What a script started beside the app is doing, in a few words; the last line it printed when it stopped with an error. */
export function alsoState(a: Pick<AlsoStatus, 'state' | 'output' | 'unheard'> & Waited): string {
  switch (a.state) {
    case 'idle':
      return idleText(a);
    case 'running':
      return a.unheard ? `running, ${lateText(a)}` : 'running';
    case 'ended':
      return a.unheard ? `ended, ${lateText(a)}` : 'ended';
    case 'failed':
      return a.output ? `stopped with an error: ${a.output}` : 'stopped with an error';
  }
}

function idleText({ port, path }: Waited): string {
  if (!port) return 'will start first';
  return `will start first, and the app waits for port ${port}${path ? ` to answer ${path}` : ''}`;
}

function lateText({ port, path }: Waited): string {
  if (!port) return 'though it had not said where it was when the app started';
  if (!path) return `though nothing had answered on port ${port} when the app started`;
  return `though ${path} on port ${port} had not answered when the app started`;
}

/** What it runs, for the person to read before saying go: the project's own code, from its package.json. */
export function alsoRuns(a: Pick<AlsoStatus, 'runs' | 'overriddenBy'>): string | null {
  if (a.runs === null) return null;
  return a.overriddenBy ? `${a.runs} (its ${a.overriddenBy} can change what really runs)` : a.runs;
}
