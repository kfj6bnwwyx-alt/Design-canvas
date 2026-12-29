import { Component, createRef } from 'react';
import { meantToType, restOn } from './panelFocus.ts';

interface Shown {
  claude: boolean;
  right: boolean;
}

const SIDES = [
  { side: 'claude', panel: '.claude-side', button: '.panel-open.is-claude' },
  { side: 'right', panel: '.app > .panel', button: '.panel-open.is-right' },
] as const;

type Side = (typeof SIDES)[number];

/** What had the focus, in a panel or on a button over the board, before a change was drawn. */
interface Held {
  from: Side;
  active: Element;
  /** A button over the board (PanelButtons.tsx): it goes as the panel it opens comes. */
  corner: boolean;
}

/** The panel `active` is in, or the one its button over the board opens. */
function heldBy(active: Element, before: Shown): Held | null {
  if (active.matches('.panel-open')) {
    const from = SIDES[active.matches('.is-claude') ? 0 : 1];
    return { from, active, corner: true };
  }
  const from = SIDES.find(({ side, panel }) => before[side] && !!document.querySelector(panel)?.contains(active));
  return from ? { from, active, corner: false } : null;
}

/**
 * A panel that goes with the focus in it, a focused control that goes from a panel that stays (the Send above the
 * message box, an Allow), or a focused button over the board that goes, hands the focus on: to the panel, or the one
 * shown in its place, else the button that brings it back, else (the interface hidden) a place of its own. It sees only
 * what draws App again (a narrow window, a yes Claude waits for, a change to the board or a run): a control a child
 * takes away by its own state hands the focus on itself (QueueSection.tsx).
 *
 * A class, because only `getSnapshotBeforeUpdate` looks before the change is drawn: after it, a focused control that
 * was taken out has left the focus on the body and nothing says where it was.
 */
export class PanelFocus extends Component<Shown> {
  private readonly nowhere = createRef<HTMLDivElement>();

  override getSnapshotBeforeUpdate(before: Shown): Held | null {
    const active = document.activeElement;
    return active ? heldBy(active, before) : null;
  }

  override componentDidUpdate(_props: Shown, _state: unknown, held: Held | null) {
    if (!held || !this.dropped(held)) return;
    const { from, active, corner } = held;
    const shown = this.props[from.side] ? from : SIDES.find(({ side }) => this.props[side]);
    const to = document.querySelector<HTMLElement>(shown ? shown.panel : from.button) ?? this.nowhere.current;
    if (!to) return;
    const nowhere = to === this.nowhere.current;
    // A button over the board was never typed in, whatever it opened.
    restOn(to, !corner && meantToType(active, { nowhere, gone: !this.props[from.side] }));
  }

  /** The panel or the control went, and nothing has moved the focus somewhere of its own. */
  private dropped({ from, active, corner }: Held): boolean {
    const closed = !corner && !this.props[from.side];
    const gone = closed || !active.isConnected || active.matches(':disabled');
    return gone && (document.activeElement === active || document.activeElement === document.body);
  }

  override render() {
    return <div ref={this.nowhere} className="focus-rest" />;
  }
}
