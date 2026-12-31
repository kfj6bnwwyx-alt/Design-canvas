import { clampDocWidth, type Doc } from '../model/board.ts';
import { type DocInfo, docFile } from '../shared/docs.ts';
import { NumberField } from './NumberField.tsx';
import { useDragSize } from './useItemDragView.ts';

interface DocProps {
  doc: Doc;
  info: DocInfo | undefined;
  onOpen: (edit: boolean) => void;
  onWidth: (width: number) => void;
  onDelete: () => void;
}

/** Properties of the selected document's card. */
export function DocPanel({ doc, info, onOpen, onWidth, onDelete }: DocProps) {
  // While its edge is dragged, the width it's dragged to.
  const width = useDragSize(doc.id) ?? doc.width;
  return (
    <section className="selection">
      <header className="sel-head">
        <span className="sel-name">Document</span>
      </header>
      <div className="group">
        <h3>{info?.title ?? doc.slug}</h3>
        <p className="hint">{docFile(doc.slug)}</p>
        {!!info?.about.length && <p className="hint">About {info.about.join(', ')}</p>}
      </div>
      <div className="group">
        <h3>Card</h3>
        <NumberField
          label="W"
          name="Card width"
          title="The card’s width on the board"
          value={`${width}px`}
          step={(value, steps) => value + steps}
          onChange={(css) => {
            const width = Number.parseFloat(css);
            if (Number.isFinite(width)) onWidth(clampDocWidth(width));
          }}
        />
        <p className="hint">
          Removing the card keeps the file. Place it again from the Board tab, under Not on the board.
        </p>
      </div>
      <footer className="panel-foot">
        <button type="button" className="text-btn" onClick={() => onOpen(false)} title="Double-click the card, or ↵">
          Open
        </button>
        <button type="button" className="text-btn" onClick={() => onOpen(true)}>
          Edit
        </button>
        <button
          type="button"
          className="text-btn danger"
          onClick={onDelete}
          title={`Take the card off the board  ⌫\nThe file stays in ${docFile(doc.slug)}, and the Board tab can place it again.`}
        >
          Remove card
        </button>
      </footer>
    </section>
  );
}
