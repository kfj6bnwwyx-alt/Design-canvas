import { useEffect, useRef } from 'react';
import { CONNECTOR_ARROWS, type Connector, type ConnectorArrow, MAX_LINE_LABEL } from './board.ts';

const ARROW_LABELS: Record<ConnectorArrow, string> = { none: 'None', end: 'At the end', both: 'At both ends' };

interface ConnectorProps {
  connector: Connector;
  /** Goes up when a double-click on the line asks to write its label. */
  labelFocus: number;
  onChange: (patch: Partial<Connector>) => void;
  onDelete: () => void;
}

/** Properties of the selected line. */
export function ConnectorPanel({ connector, labelFocus, onChange, onDelete }: ConnectorProps) {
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
        <p className="hint">Drag either end to attach it to something else.</p>
      </div>
      <footer className="panel-foot">
        <button type="button" className="text-btn danger" onClick={onDelete} title="Delete line  ⌫">
          Delete line
        </button>
      </footer>
    </section>
  );
}
