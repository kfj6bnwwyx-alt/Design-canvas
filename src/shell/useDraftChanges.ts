import { changedDraftPages } from '../shared/drafts.ts';
import { useServerEvent } from './serverEvents.ts';

/** A draft's file was changed by something other than the canvas: show it again on every screen that has it. */
export function useDraftChanges(reload: (page: string) => void): void {
  useServerEvent('drafts-changed', (data) => {
    for (const page of changedDraftPages(data)) reload(page);
  });
}
