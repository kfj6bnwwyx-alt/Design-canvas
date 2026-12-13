import { claimCommand } from './commandClaims.ts';
import { useServerEvent } from './serverEvents.ts';

/**
 * Like `useServerEvent`, for a request from Claude that changes the board and must happen once however many tabs are
 * open: `handler` runs only in the tab that claimed it (`commandClaims.ts`).
 */
export function useClaimedEvent(event: string, handler: (data: unknown) => void): void {
  useServerEvent(event, (data) => {
    claimCommand(data)
      .then((won) => won && handler(data))
      .catch(() => {});
  });
}
