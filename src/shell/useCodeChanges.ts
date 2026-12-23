import { parseCodeChange } from '../shared/codeChange.ts';
import { codeChanges } from './codeChanges.ts';
import { useServerEvent } from './serverEvents.ts';

/** Hears from the server that the project's code changed, for resting screens and verification to go by. */
export function useCodeChanges(): void {
  useServerEvent('code-changed', (data) => {
    const change = parseCodeChange(data);
    if (change) codeChanges.note(change);
  });
}
