import { useEffect } from 'react';
import type { AskRequest } from '../shared/claude.ts';
import { draftSlug } from '../shared/drafts.ts';
import { openRunChoice } from './runChoiceStore.ts';
import { type ClaudeRunsApi, useClaude } from './useClaude.ts';
import type { PanelView } from './useUiState.ts';

export interface AskClaudeApi {
  runs: ClaudeRunsApi;
  ask: (request: AskRequest) => Promise<boolean>;
  /** Something on the way to asking went wrong: the panel says what. */
  report: (err: Error) => void;
}

/** Claude from the board: asking shows the conversation, and so does Claude needing a yes. */
export function useAskClaude(
  setPanelView: (view: PanelView) => void,
  reloadPage: (page: string) => void,
  /** Whose choice of model and effort it is; null until the project is known. */
  project: string | null,
): AskClaudeApi {
  useEffect(() => openRunChoice(project), [project]);
  const runs = useClaude({
    onApproval: () => setPanelView('claude'),
    // A draft Claude changed by hand rather than with draft_screen hasn't reloaded yet.
    onFinished: (turn) => {
      if (turn.page && draftSlug(turn.page)) reloadPage(turn.page);
    },
  });
  const ask = async (request: AskRequest) => {
    setPanelView('claude');
    return runs.ask(request);
  };
  /** Something on the way to asking went wrong: the panel says what. */
  const report = (err: Error) => {
    setPanelView('claude');
    runs.report(err);
  };
  return { runs, ask, report };
}
