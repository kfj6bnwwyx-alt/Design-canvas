import { useEffect, useRef } from 'react';
import { CONNECTOR_ARROWS, type Connector, type ConnectorArrow, MAX_LINE_LABEL } from '../model/board.ts';
import { END_NAMES, type EndName } from '../model/lineEnds.ts';
import type { EndInfo } from './endNames.ts';

const ARROW_LABELS: Record<ConnectorArrow, string> = { none: 'None', end: 'At the end', both: 'At both ends' };

interface ConnectorProps {
  connector: Connector;
  /** What each end is on. */
  ends: Record<EndName, EndInfo>;
  /** Put an end that's on an element on its whole screen. */
  onWholeScreen: (which: EndName) => void;
  /** Goes up when a double-click on the line asks to write its label. */
  labelFocus: number;
  onChange: (patch: Partial<Connector>) => void;
  onDelete: () => void;
}

/** Properties of the selected line. */
const END_LABELS: Record<EndName, string> = { from: 'From', to: 'To' };

/** What one end is on, with the way to put it on the whole screen when it's on an element. */
function EndRow({ which, end, onWholeScreen }: { which: EndName; end: EndInfo; onWholeScreen: () => void }) {
  return (
    <div className="line-end" data-end={which}>
      <span className="line-end-which">{END_LABELS[which]}</span>
      <span className="line-end-name">{end.name}</span>
      {end.lost && <p className="hint">Its element isn’t on the page now, so it’s on the screen’s side.</p>}
      {end.onElement && (
        <button type="button" className="text-btn" onClick={onWholeScreen}>
          Attach to the whole screen
        </button>
      )}
    </div>
  );
}

export function ConnectorPanel({ connector, ends, labelFocus, onChange, onWholeScreen, onDelete }: ConnectorProps) {
  const label = useRef<HTMLInputElement>(null);
  const asked = useRef(labelFocus);
  useEffect(() => {
    if (asked.current === labelFocus) return;
    asked.current = labelFocus;
    label.current?.focus();
    label.current?.select();
  }, [labelFocus]);
  return (
    <section className="selection">
      <header className="sel-head">
        <span className="sel-name">Line</span>
      </header>
      <div className="group">
        <h3>Label</h3>
        <label className="field wide">
          <input
            ref={label}
            value={connector.label ?? ''}
            placeholder="Double-click the line"
            onChange={(e) => onChange({ label: e.target.value })}
            maxLength={MAX_LINE_LABEL}
            aria-label="Line label"
          />
        </label>
      </div>
      <div className="group">
        <h3>Arrow</h3>
        <label className="field wide">
          <select
            value={connector.arrow}
            onChange={(e) => onChange({ arrow: e.target.value as ConnectorArrow })}
            aria-label="Arrow"
          >
            {CONNECTOR_ARROWS.map((a) => (
              <option key={a} value={a}>
                {ARROW_LABELS[a]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="group">
        <h3>Style</h3>
        <label className="field wide">
          <select
            value={connector.dash ? 'dashed' : 'solid'}
            onChange={(e) => onChange({ dash: e.target.value === 'dashed' })}
            aria-label="Line style"
          >
            <option value="solid">Solid</option>
            <option value="dashed">Dashed</option>
          </select>
        </label>
      </div>
      <div className="group">
        <h3>Ends</h3>
        {END_NAMES.map((which) => (
          <EndRow key={which} which={which} end={ends[which]} onWholeScreen={() => onWholeScreen(which)} />
        ))}
        <p className="hint">
          Drag either end to attach it to something else. Inside a screen it takes the element under it; at the screen’s
          edge, or with Alt held, the whole screen.
        </p>
      </div>
      <footer className="panel-foot">
        <button type="button" className="text-btn danger" onClick={onDelete} title="Delete line  ⌫">
          Delete line
        </button>
      </footer>
    </section>
  );
}
