import { Component, createRef, type ReactNode } from 'react';
import { DELETES, restOn } from './panelFocus.ts';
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

/** Where the focus may rest as what had it goes, `⌫` deleting nothing there (panelFocus.ts); else App's own place. */
const HOMES = ['.claude-side', '.app > .panel', '.stage-wrap'];

/** What had the focus before the part failed or was drawn again, and which of `HOMES` it was in. */
interface Held {
  active: Element;
  home: string | undefined;
}

/**
 * Anything thrown while drawing one part of the canvas: that part says so and can be drawn again, and the rest (the
 * board, what's typed elsewhere, a yes waiting) stays as it was. `ErrorBoundary` is what's left round everything.
 */
export class PartBoundary extends Component<Props, State> {
  state: State = { failed: false, tired: false };
  private failures: number[] = [];
  private readonly logged = new Set<string>();
  private readonly box = createRef<HTMLDivElement>();

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    this.log(error);
    const now = Date.now();
    this.failures = [...this.failures.filter((at) => now - at < WITHIN), now];
    this.setState({ tired: this.failures.length >= TRIES });
  }

  /** One fault is written once, however often the part meets it. */
  private log(error: unknown) {
    const fault = String(error);
    if (this.logged.has(fault)) return;
    this.logged.add(fault);
    console.error(`The canvas: ${this.props.name} stopped working.`, error);
  }

  override getSnapshotBeforeUpdate(_props: Props, was: State): Held | null {
    const active = document.activeElement;
    // Failed before and after is looked at too: a retry that fails again puts a new box in the old one's place.
    if (!(was.failed || this.state.failed) || !active || active === document.body) return null;
    return { active, home: HOMES.find((home) => active.closest(home)) };
  }

  override componentDidUpdate(before: Props, was: State, held?: Held | null) {
    if (held) this.keepFocus(held);
    // Not where the change is what broke it: it was drawn once already. Nor once trying again is no use.
    const again = was.failed && this.state.failed && !this.state.tired && before.resetKey !== this.props.resetKey;
    if (again) this.setState({ failed: false });
  }

  /** The focus went with what was taken out: left on the body, what's typed next would be the board's. */
  private keepFocus({ active, home }: Held) {
    if (active.isConnected) return;
    if (document.activeElement !== document.body && document.activeElement !== active) return;
    const to =
      this.box.current ??
      (home ? document.querySelector<HTMLElement>(home) : null) ??
      document.querySelector<HTMLElement>('.focus-rest');
    // Someone whose part failed may be typing still; someone who pressed Try again isn't.
    if (to) restOn(to, this.state.failed);
  }

  private words() {
    const { name, onClose, onReload = () => location.reload() } = this.props;
    return (
      // A press here is this box's own: on the board it would let go of what's selected or start a drag. So is a key
      // that deletes, on the box or its buttons.
      <div
        ref={this.box}
        className="part-crash"
        role="alert"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => DELETES.has(e.key) && e.stopPropagation()}
      >
        <p>{name} stopped working.</p>
        {this.state.tired ? (
          <button type="button" className="text-btn" onClick={onReload}>
            Reload the canvas
          </button>
        ) : (
          <button type="button" className="text-btn" onClick={() => this.setState({ failed: false })}>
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
export function reportCaught(error: unknown, info: { errorBoundary?: unknown; componentStack?: string }) {
  if (!(info.errorBoundary instanceof PartBoundary)) console.error(error, info.componentStack ?? '');
}

/** Words of a part that floats over the board, above the toolbar. */
export const floating = (words: ReactNode) => <div className="part-float">{words}</div>;

/** The same for what lies beside the board rather than on it: from the top, so that the two never meet. */
export const floatingTop = (words: ReactNode) => <div className="part-float is-top">{words}</div>;

/** For what has no place for words, a line or a marker on the board: it isn't there, and the console says why. */
export const unseen = () => null;

/** Words of a dialog, in the middle of the window. The board's keys stay off behind it, as behind the dialog. */
export const inDialog = (words: ReactNode) => (
  <div className="part-dialog" data-over-board>
    {words}
  </div>
);
