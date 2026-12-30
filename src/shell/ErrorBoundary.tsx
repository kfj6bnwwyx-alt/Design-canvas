import { Component, type ReactNode } from 'react';
import './ErrorBoundary.css';

interface Props {
  children?: ReactNode;
  onReload?: () => void;
  /** What to say, where this isn't the canvas: the published board. */
  words?: { title: string; text: string; reload: string };
}

const CANVAS_WORDS = {
  title: 'The canvas stopped drawing',
  text:
    "Something went wrong while drawing the board or the panel. Your app and its source aren't affected. Reloading " +
    'brings back what was last saved.',
  reload: 'Reload the canvas',
};

/** Anything thrown while drawing the shell: says what happened and offers a way back, rather than a blank page. */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(thrown: unknown) {
    return { error: thrown instanceof Error ? thrown : new Error(String(thrown)) };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const { title, text, reload } = this.props.words ?? CANVAS_WORDS;
    return (
      <div className="crash" role="alert">
        <h1>{title}</h1>
        <p>{text}</p>
        {/* Not where the words are given: a published board is anyone's, and a message can quote what's on it. */}
        {!this.props.words && <pre>{error.message}</pre>}
        <button type="button" className="text-btn" onClick={this.props.onReload ?? (() => location.reload())}>
          {reload}
        </button>
      </div>
    );
  }
}
