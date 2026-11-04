import { Component, type ReactNode } from 'react';
import './ErrorBoundary.css';

interface Props {
  children?: ReactNode;
  onReload?: () => void;
}

/** Anything thrown while drawing the shell: says what happened and offers a way back, rather than a blank page. */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(thrown: unknown) {
    return { error: thrown instanceof Error ? thrown : new Error(String(thrown)) };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="crash" role="alert">
        <h1>The canvas stopped drawing</h1>
        <p>
          Something went wrong while drawing the board or the panel. Your app and its source aren't affected. Reloading
          brings back what was last saved.
        </p>
        <pre>{error.message}</pre>
        <button type="button" className="text-btn" onClick={this.props.onReload ?? (() => location.reload())}>
          Reload the canvas
        </button>
      </div>
    );
  }
}
