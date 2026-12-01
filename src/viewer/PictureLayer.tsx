import type { ElementSnapshot } from '../shared/protocol.ts';
import { type Box, bandsOf, boxOf, tagSpot, tagText, widths } from './pictureBox.ts';
import type { Size } from './pictureSpot.ts';

interface Props {
  hovered: ElementSnapshot | null;
  selected: ElementSnapshot | null;
  /** The screen's px per picture px. */
  scale: number;
  screen: Size;
  /** The board's zoom. */
  zoom: number;
}

const place = (b: Box) => ({ left: b.left, top: b.top, width: b.width, height: b.height });

/** The selected element's margin and padding, as the inspector shows them. */
function Bands({ el, scale }: { el: ElementSnapshot; scale: number }) {
  const { margin, padding } = bandsOf(el, scale);
  return (
    <>
      <div className="pl-band is-margin" style={{ ...place(margin.box), borderWidth: widths(margin.widths) }} />
      <div className="pl-band is-padding" style={{ ...place(padding.box), borderWidth: widths(padding.widths) }} />
    </>
  );
}

/**
 * What the inspector draws in a page, drawn over a saved picture: a dashed box and a name tag on what the pointer is
 * over, a solid box with its margin and padding on what's selected. It is a picture of the same thing, so it is
 * hidden from assistive technology; the panel says what is selected.
 */
export function PictureLayer({ hovered, selected, scale: pictureScale, screen, zoom }: Props) {
  // The layer is drawn as big as the screen looks, so everything in it is in px as seen.
  const scale = pictureScale * zoom;
  const seen = { width: screen.width * zoom, height: screen.height * zoom };
  const shown = hovered && hovered !== selected ? hovered : null;
  const tagged = shown ?? selected;
  const tagBox = tagged && boxOf(tagged.rect, scale);
  return (
    <div className="picture-layer" aria-hidden="true">
      {selected && <Bands el={selected} scale={scale} />}
      {shown && <div className="pl-box is-hover" style={place(boxOf(shown.rect, scale))} />}
      {selected && <div className="pl-box is-selected" style={place(boxOf(selected.rect, scale))} />}
      {tagged && tagBox && (
        <div className="pl-tag" style={tagSpot(tagBox, seen)}>
          {tagText(tagged)}
        </div>
      )}
    </div>
  );
}
