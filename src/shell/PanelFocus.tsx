import { Component } from 'react';
import { restOn } from './panelFocus.ts';

interface Shown {
  claude: boolean;
  right: boolean;
}

const SIDES = [
  { side: 'claude', panel: '.claude-side', button: '.panel-open.is-claude' },
  { side: 'right', panel: '.app > .panel', button: '.panel-open.is-right' },
] as const;

type Side = (typeof SIDES)[number];

/**
 * A panel that goes with the focus in it hands the focus to the one shown, or to the button that brings it back,
 * whatever took it away: a narrow window, a yes Claude waits for, or a press in the panel itself.
 *
 * A class, because only `getSnapshotBeforeUpdate` looks before the change is drawn: after it, a focused control that
 * was taken out has left the focus on the body and nothing says where it was.
 */
export class PanelFocus extends Component<Shown> {
  override getSnapshotBeforeUpdate(before: Shown): Side | null {
    const holds = ({ side, panel }: Side) =>
      before[side] && !this.props[side] && !!document.querySelector(panel)?.contains(document.activeElement);
    return SIDES.find(holds) ?? null;
  }

  override componentDidUpdate(_props: Shown, _state: unknown, left: Side | null) {
    if (!left) return;
    const shown = SIDES.find(({ side }) => this.props[side]);
    const to = document.querySelector<HTMLElement>(shown ? shown.panel : left.button);
    if (to) restOn(to);
  }

  override render() {
    return null;
  }
}
