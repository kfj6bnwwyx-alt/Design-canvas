// What a component's page is given of the rest of the canvas: the screens, the tokens and Claude.

import { describePrompt, screenFor } from './componentsList.ts';
import type { ShellDomains } from './domains.ts';
import type { Ready } from './ready.ts';
import { askTokenJump } from './tokenJump.ts';

export function componentPageProps(
  ready: Ready,
  {
    view,
    outline,
    edits,
    selection,
    claude,
  }: Pick<ShellDomains, 'view' | 'outline' | 'edits' | 'selection' | 'claude'>,
) {
  return {
    canAsk: !claude.runs.unavailable,
    tokens: new Set(edits.tokens.rows.map((row) => row.name)),
    screenOf: (route: string | undefined) => screenFor(route, ready.board.frames),
    onScreen: (frameId: string) => {
      const entry = outline.entries.find((e) => e.id === frameId);
      if (entry) outline.pick(entry);
    },
    // The Tokens list shows in Controls while nothing is chosen.
    onToken: (name: string) => {
      selection.clearSelection();
      askTokenJump(name);
      view.panels.showRight('controls');
    },
    onDescribe: (detail: { name: string; file: string }) => {
      void claude.ask({ prompt: describePrompt(detail), mode: 'change' });
    },
  };
}
