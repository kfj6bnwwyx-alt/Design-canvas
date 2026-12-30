import { Component, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { restOn } from './panelFocus.ts';
import './ErrorBoundary.css';

interface Props {
  /** What the person calls this part: "Controls stopped working." */
  name: string;
  /** A change to this draws the part again after it failed: what it shows has changed. */
  resetKey?: unknown;
  /** Where the words go, where they can't go where the part was: a panel's own box, a card's spot on the board. */
  wrap?: (words: ReactNode) => ReactNode;
  /** A dialog that has failed can't be closed from inside it. */
  onClose?: () => void;
  onReload?: () => void;
  children?: ReactNode;
}

interface State {
  failed: boolean;
  /** It keeps failing: trying again is no use. */
  tired: boolean;
}

/** This many failures within this long, and a reload is offered in place of another try. */
const TRIES = 3;
const WITHIN = 10_000;

/** What a button may rest the focus on as it goes, where `⌫` deletes nothing (panelFocus.ts). */
const HOMES = '.claude-side, .app > .panel, .stage-wrap';

/**
 * Anything thrown while drawing one part of the canvas: that part says so and can be drawn again, and the rest (the
 * board, what's typed elsewhere, a yes waiting) stays as it was. `ErrorBoundary` is what's left round everything.
 */
export class PartBoundary extends Component<Props, State> {
  state: State = { failed: false, tired: false };
  private failures: number[] = [];

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error(`The canvas: ${this.props.name} stopped working.`, error);
    const now = Date.now();
    this.failures = [...this.failures.filter((at) => now - at < WITHIN), now];
    this.setState({ tired: this.failures.length >= TRIES });
  }

  override componentDidUpdate(before: Props, was: State) {
    // Not where the change is what broke it: it was drawn once already.
    if (was.failed && this.state.failed && before.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  private tryAgain(button: HTMLButtonElement) {
    const home = button.closest<HTMLElement>(HOMES);
    flushSync(() => this.setState({ failed: false }));
    if (home && document.activeElement === document.body) restOn(home, false);
  }

  private words() {
    const { name, onClose, onReload = () => location.reload() } = this.props;
    return (
      // A press here is this box's own: on the board it would let go of what's selected or start a drag.
      <div className="part-crash" role="alert" onPointerDown={(e) => e.stopPropagation()}>
        <p>{name} stopped working.</p>
        {this.state.tired ? (
          <button type="button" className="text-btn" onClick={onReload}>
            Reload the canvas
          </button>
        ) : (
          <button type="button" className="text-btn" onClick={(e) => this.tryAgain(e.currentTarget)}>
            Try again
          </button>
        )}
        {onClose && (
          <button type="button" className="text-btn" onClick={onClose}>
            Close
          </button>
        )}
      </div>
    );
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    const words = this.words();
    return this.props.wrap ? this.props.wrap(words) : words;
  }
}

/**
 * For `createRoot`'s `onCaughtError`: a part writes its own error to the console, with its name, so React doesn't write
 * it too. Every other boundary's is written as React would.
 */
export function reportCaught(error: unknown, info: { errorBoundary?: unknown }) {
  if (!(info.errorBoundary instanceof PartBoundary)) console.error(error);
}

/** Words of a part that floats over the board. */
export const floating = (words: ReactNode) => <div className="part-float">{words}</div>;

/** Words of a dialog, in the middle of the window. */
export const inDialog = (words: ReactNode) => <div className="part-dialog">{words}</div>;
