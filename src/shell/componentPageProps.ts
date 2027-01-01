// What a component's page is given of the rest of the canvas: the screens, the tokens and Claude.

import { askAddPages } from './addPagesAsk.ts';
import { describePrompt, screenFor } from './componentsList.ts';
import type { ShellDomains } from './domains.ts';
import { editComponent } from './editComponent.ts';
import { ofCountable, onBoardText } from './instanceCounts.ts';
import { reachStore } from './reachStore.ts';
import type { Ready } from './ready.ts';
import { askTokenJump } from './tokenJump.ts';

type Domains = Pick<ShellDomains, 'view' | 'outline' | 'edits' | 'selection' | 'claude' | 'components'>;

/** What the page says of the board, and what its two buttons do. */
function onBoard({ outline, selection, components }: Domains) {
  const { on: found, outlined, toggleOutline, goTo } = components.instances;
  const on = ofCountable(found, components.open?.countable ?? 'yes');
  const { similar } = selection;
  // Where the instances can't be counted, what's like the selected element is what there is to outline.
  const alike = on.unmarked && similar.available;
  const go =
    on.first === null || on.unmarked
      ? null
      : () => {
          const screen = on.first as string;
          const entry = outline.entries.find((e) => e.id === screen);
          if (entry) outline.pick(entry);
          goTo(screen);
        };
  const { open } = components;
  return {
    // One whose outermost element is another component's has none of its own to select and change.
    onEdit: open && editComponent(open, open.countable === 'no' ? null : go, askAddPages, () => reachStore.everyNext()),
    text: onBoardText(on),
    outlined: on.unmarked ? similar.on : outlined,
    canOutline: alike || (!on.unmarked && (outlined || on.count > 0)),
    onOutline: alike ? similar.toggle : toggleOutline,
    onGo: go,
  };
}

export function componentPageProps(ready: Ready, domains: Domains) {
  const { view, outline, edits, selection, claude } = domains;
  return {
    onBoard: onBoard(domains),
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
