import { useEffect } from 'react';
import type { AskRequest } from '../shared/claude.ts';
import { draftSlug } from '../shared/drafts.ts';
import { openRunChoice } from './runChoiceStore.ts';
import { type ClaudeRunsApi, useClaude } from './useClaude.ts';

export interface AskClaudeApi {
  runs: ClaudeRunsApi;
  ask: (request: AskRequest) => Promise<boolean>;
  /** Something on the way to asking went wrong: the panel says what. */
  report: (err: Error) => void;
}

/** Claude from the board: asking opens its panel, and so does Claude needing a yes. */
export function useAskClaude(
  openClaude: () => void,
  reloadPage: (page: string) => void,
  /** Whose choice of model and effort it is; null until the project is known. */
  project: string | null,
): AskClaudeApi {
  useEffect(() => openRunChoice(project), [project]);
  const runs = useClaude({
    onApproval: () => openClaude(),
    // A draft Claude changed by hand rather than with draft_screen hasn't reloaded yet.
    onFinished: (turn) => {
      if (turn.page && draftSlug(turn.page)) reloadPage(turn.page);
    },
  });
  const ask = async (request: AskRequest) => {
    openClaude();
    return runs.ask(request);
  };
  /** Something on the way to asking went wrong: the panel says what. */
  const report = (err: Error) => {
    openClaude();
    runs.report(err);
  };
  return { runs, ask, report };
}
