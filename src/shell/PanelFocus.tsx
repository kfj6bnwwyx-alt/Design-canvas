import { Component, createRef } from 'react';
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

/** What had the focus in a panel before a change was drawn. */
interface Held {
  from: Side;
  active: Element;
}

/**
 * A panel that goes with the focus in it, or a focused control that goes from a panel that stays (the Send above the
 * message box, an Allow), hands the focus on: to the panel, or the one shown in its place, else the button that brings
 * it back, else (the interface hidden) a place of its own. It sees only what draws App again (a narrow window, a yes
 * Claude waits for, a change to the board or a run): a control a child takes away by its own state hands the focus on
 * itself (QueueSection.tsx).
 *
 * A class, because only `getSnapshotBeforeUpdate` looks before the change is drawn: after it, a focused control that
 * was taken out has left the focus on the body and nothing says where it was.
 */
export class PanelFocus extends Component<Shown> {
  private readonly nowhere = createRef<HTMLDivElement>();

  override getSnapshotBeforeUpdate(before: Shown): Held | null {
    const active = document.activeElement;
    if (!active) return null;
    const from = SIDES.find(({ side, panel }) => before[side] && !!document.querySelector(panel)?.contains(active));
    return from ? { from, active } : null;
  }

  override componentDidUpdate(_props: Shown, _state: unknown, held: Held | null) {
    if (!held || !this.dropped(held)) return;
    const { from } = held;
    const shown = this.props[from.side] ? from : SIDES.find(({ side }) => this.props[side]);
    const to = document.querySelector<HTMLElement>(shown ? shown.panel : from.button) ?? this.nowhere.current;
    // Someone whose panel went may be about to type; someone whose button went from under the press wasn't.
    if (to) restOn(to, !this.props[from.side] || !held.active.matches('button'));
  }

  /** The panel or the control went, and nothing has moved the focus somewhere of its own. */
  private dropped({ from, active }: Held): boolean {
    const gone = !this.props[from.side] || !active.isConnected || active.matches(':disabled');
    return gone && (document.activeElement === active || document.activeElement === document.body);
  }

  override render() {
    return <div ref={this.nowhere} className="focus-rest" />;
  }
}
