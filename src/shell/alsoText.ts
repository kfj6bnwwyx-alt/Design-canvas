import type { AlsoStatus } from '../shared/appStatus.ts';

/** What a script started beside the app is doing, in a few words; the last line it printed when it stopped with an error. */
export function alsoState(a: Pick<AlsoStatus, 'state' | 'output' | 'unheard'>): string {
  switch (a.state) {
    case 'idle':
      return 'will start first';
    case 'running':
      return a.unheard ? 'running, though it had not said where it was when the app started' : 'running';
    case 'ended':
      return 'ended';
    case 'failed':
      return a.output ? `stopped with an error: ${a.output}` : 'stopped with an error';
  }
}

/** What it runs, for the person to read before saying go: the project's own code, from its package.json. */
export function alsoRuns(a: Pick<AlsoStatus, 'runs' | 'overriddenBy'>): string | null {
  if (a.runs === null) return null;
  return a.overriddenBy ? `${a.runs} (its ${a.overriddenBy} can change what really runs)` : a.runs;
}
