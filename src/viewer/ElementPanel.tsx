import { CopyButton } from './CopyButton.tsx';
import type { ElementPanel as Panel, PanelRow, SideNames, Sides } from './elementPanel.ts';

interface Props {
  panel: Panel;
  /** Where the values come from, when it isn't a page running now. */
  saved: string | null;
  /** Bumped by ⇧C to copy the name. */
  copySignal: number;
  onParent: () => void;
  onChild: () => void;
  onClose: () => void;
}

function Rows({ title, rows }: { title: string; rows: PanelRow[] }) {
  return (
    <section className="ep-group" aria-label={title}>
      <h3>{title}</h3>
      <dl className="ep-rows">
        {rows.map((r) => (
          <div key={`${r.prop}:${r.label}`} className="ep-row" title={r.prop}>
            <dt>{r.label}</dt>
            <dd>
              {r.swatch && <span className="ep-swatch" style={{ background: r.swatch }} aria-hidden="true" />}
              {r.value}
              {r.from && <span className="ep-from">{r.from}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

/** Four numbers around a box, each where its side is. */
function Ring({ name, sides, from }: { name: 'margin' | 'padding'; sides: Sides; from: SideNames }) {
  return (
    <>
      <span className="ep-ring-name">{name}</span>
      {SIDES.map((side) => (
        <span
          key={side}
          className={`ep-side is-${side}`}
          title={`${name}-${side}: ${sides[side]}${from[side] ? ` · ${from[side]}` : ''}`}
        >
          {sides[side] === '0' ? '–' : sides[side]}
        </span>
      ))}
    </>
  );
}

/** The box model as the browser's tools draw it: margin outside, padding inside, the content's size in the middle. */
function BoxModel({ box }: { box: Panel['box'] }) {
  const said = (s: Sides) => `${s.top} ${s.right} ${s.bottom} ${s.left}`;
  return (
    <figure
      className="ep-box"
      aria-label={`Margin ${said(box.margin)}, padding ${said(box.padding)}, size ${box.width} by ${box.height}`}
    >
      <div className="ep-margin" aria-hidden="true">
        <Ring name="margin" sides={box.margin} from={box.sideFrom.margin} />
        <div className="ep-padding">
          <Ring name="padding" sides={box.padding} from={box.sideFrom.padding} />
          <div className="ep-content">
            {box.width} × {box.height}
          </div>
        </div>
      </div>
      <BoxFrom from={box.from} />
    </figure>
  );
}

const FIGURE_ROWS = { padding: 'Padding', margin: 'Margin', size: 'Size' } as const;

/** What set the padding, margin and size, under the figure, when the page said. */
function BoxFrom({ from }: { from: Panel['box']['from'] }) {
  const rings = (['padding', 'margin', 'size'] as const).filter((ring) => from[ring]);
  if (!rings.length) return null;
  return (
    <figcaption>
      <dl className="ep-rows ep-box-from">
        {rings.map((ring) => (
          <div key={ring} className="ep-row">
            <dt>{FIGURE_ROWS[ring]}</dt>
            <dd>
              <span className="ep-from">{from[ring]}</span>
            </dd>
          </div>
        ))}
      </dl>
    </figcaption>
  );
}

/** Where the element sits: its ancestors down to it, and the way up or down a level. */
function Crumbs({ crumbs, onParent, onChild }: Pick<Props, 'onParent' | 'onChild'> & { crumbs: string[] }) {
  const shown = crumbs.length > 5 ? ['…', ...crumbs.slice(-4)] : crumbs;
  return (
    <div className="ep-crumbs">
      <ol aria-label="Ancestors">
        {shown.map((c, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a path's steps repeat and have nothing else to tell them apart
          <li key={i} aria-current={i === shown.length - 1 ? 'location' : undefined}>
            <code>{c}</code>
          </li>
        ))}
      </ol>
      <div className="ep-walk">
        <button
          type="button"
          className="viewer-btn"
          onClick={onParent}
          disabled={crumbs.length < 2}
          title={crumbs.length < 2 ? 'This is the top of the page' : 'Select the parent  ⇧↵'}
        >
          Parent
        </button>
        <button type="button" className="viewer-btn" onClick={onChild} title="Select the first child  ↵">
          First child
        </button>
      </div>
    </div>
  );
}

/** What an inspected element is, as text: nothing here changes it. */
export function ElementPanel({ panel, saved, copySignal, onParent, onChild, onClose }: Props) {
  return (
    <section className="viewer-element" aria-label="Inspected element">
      <header className="ep-head">
        <code className="ep-label">{panel.label}</code>
        <span className="ep-size">{panel.size}</span>
        <button
          type="button"
          className="viewer-btn is-icon"
          onClick={onClose}
          aria-label="Stop inspecting this element"
          title="Deselect  Esc"
        >
          ×
        </button>
      </header>
      {panel.isPrivate && (
        <p className="ep-saved">Marked private: what it says is left out of this board, and covered in its picture.</p>
      )}
      {saved && <p className="ep-saved">{saved}</p>}
      <CopyButton text={panel.name} what="the element’s name" signal={copySignal} className="is-name" />
      <Crumbs crumbs={panel.crumbs} onParent={onParent} onChild={onChild} />
      <BoxModel box={panel.box} />
      <Rows title="Type" rows={panel.type} />
      <Rows title="Appearance" rows={panel.fill} />
      <Rows title="Layout" rows={panel.layout} />
      <section className="ep-group" aria-label="Classes">
        <h3>Classes</h3>
        {panel.classes.length ? (
          <CopyButton text={panel.classes.join(' ')} what="the classes" className="is-code" />
        ) : (
          <p className="ep-none">None</p>
        )}
        <p className="ep-note">
          Values are as the page computed them. The token or class that set one is beside it where the page could say; a
          published board doesn’t carry the project’s scale.
        </p>
      </section>
      <section className="ep-group" aria-label="Selector">
        <h3>Selector</h3>
        <CopyButton text={panel.selector} what="the selector" className="is-code" />
      </section>
    </section>
  );
}
