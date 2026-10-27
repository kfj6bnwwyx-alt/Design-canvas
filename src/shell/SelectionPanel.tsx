import { useState, type ReactNode } from 'react';
import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import { NumberField } from './NumberField.tsx';
import type { CssScale } from './scale.ts';

interface Props {
  el: ElementSnapshot;
  scale: CssScale;
  /** Props with a pending change on this element. */
  changed: Set<string>;
  onChange: (prop: StyleProp, value: string) => void;
  onSelectParent: () => void;
  onReset: () => void;
}

const WEIGHTS = ['100', '200', '300', '400', '500', '600', '700', '800', '900'];
const SIDES = ['top', 'right', 'bottom', 'left'] as const;
const SIDE_LABEL = { top: 'T', right: 'R', bottom: 'B', left: 'L' };

export function SelectionPanel({ el, scale, changed, onChange, onSelectParent, onReset }: Props) {
  const px = (prop: StyleProp) => (n: number) => onChange(prop, `${n}px`);
  const step = (prop: StyleProp) => (v: number, s: number) => scale.step(prop, v, s);
  const hasGap = /flex|grid/.test(el.display);

  return (
    <section className="selection">
      <header className="selection-head">
        <div className="crumbs" title={el.ancestors.join(' › ')}>
          {el.ancestors.slice(-2).map((a, i) => (
            <span key={i} className="crumb">
              {a}
            </span>
          ))}
        </div>
        <div className="selection-title">
          <code className="tag-name">{el.tag}</code>
          <span className="dims">
            {Math.round(el.rect.width)}×{Math.round(el.rect.height)}
          </span>
          <span className="grow" />
          <button className="btn ghost small" onClick={onSelectParent} disabled={!el.ancestors.length}>
            ↑ Parent
          </button>
        </div>
        <dl className="facts">
          <dt>selector</dt>
          <dd>
            <code>{el.selector}</code>
          </dd>
          {el.classes && (
            <>
              <dt>class</dt>
              <dd>
                <code>{el.classes}</code>
              </dd>
            </>
          )}
          {el.text && (
            <>
              <dt>text</dt>
              <dd className="text">{el.text}</dd>
            </>
          )}
        </dl>
      </header>

      <Group title="Typography">
        <div className="row">
          <NumberField
            label="Size"
            value={el.styles['font-size']}
            onChange={px('font-size')}
            step={step('font-size')}
            changed={changed.has('font-size')}
          />
          <NumberField
            label="Line"
            title="line-height (px)"
            value={el.styles['line-height']}
            onChange={px('line-height')}
            step={step('line-height')}
            changed={changed.has('line-height')}
          />
          <label className={`field${changed.has('font-weight') ? ' is-changed' : ''}`}>
            <span className="field-label static">Weight</span>
            <select value={el.styles['font-weight']} onChange={(e) => onChange('font-weight', e.target.value)}>
              {!WEIGHTS.includes(el.styles['font-weight']) && <option>{el.styles['font-weight']}</option>}
              {WEIGHTS.map((w) => (
                <option key={w}>{w}</option>
              ))}
            </select>
          </label>
        </div>
      </Group>

      <Group title="Spacing">
        <BoxSides name="padding" el={el} changed={changed} onChange={onChange} px={px} step={step} />
        <BoxSides name="margin" el={el} changed={changed} onChange={onChange} px={px} step={step} />
        <div className="row">
          <NumberField
            label="Gap"
            title={hasGap ? 'gap (row and column)' : 'gap applies to flex and grid containers'}
            value={el.styles.gap}
            onChange={px('gap')}
            step={step('gap')}
            changed={changed.has('gap')}
            disabled={!hasGap}
          />
        </div>
      </Group>

      <footer className="selection-foot">
        <button className="btn ghost" onClick={onReset} disabled={!changed.size && !el.overridden.length}>
          Reset element
        </button>
      </footer>
    </section>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="group">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

interface BoxProps {
  name: 'padding' | 'margin';
  el: ElementSnapshot;
  changed: Set<string>;
  onChange: (prop: StyleProp, value: string) => void;
  px: (prop: StyleProp) => (n: number) => void;
  step: (prop: StyleProp) => (v: number, s: number) => number;
}

/** Four sides; with the link on, editing one side sets all four. */
function BoxSides({ name, el, changed, onChange, px, step }: BoxProps) {
  const [linked, setLinked] = useState(false);
  return (
    <div className="box">
      <div className="box-head">
        <span className={`swatch ${name}`} />
        <span>{name === 'padding' ? 'Padding' : 'Margin'}</span>
        <button
          className={`link${linked ? ' on' : ''}`}
          onClick={() => setLinked(!linked)}
          title={linked ? 'Sides linked: editing one sets all four' : 'Link all four sides'}
          aria-pressed={linked}
        >
          {linked ? '⛓ linked' : '⛓'}
        </button>
      </div>
      <div className="row four">
        {SIDES.map((side) => {
          const prop = `${name}-${side}` as StyleProp;
          return (
            <NumberField
              key={side}
              label={SIDE_LABEL[side]}
              title={prop}
              value={el.styles[prop]}
              onChange={
                linked ? (n) => SIDES.forEach((s) => onChange(`${name}-${s}` as StyleProp, `${n}px`)) : px(prop)
              }
              step={step(prop)}
              changed={changed.has(prop)}
            />
          );
        })}
      </div>
    </div>
  );
}
