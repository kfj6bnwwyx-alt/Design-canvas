import { type MouseEvent, memo, type ReactNode } from 'react';
import type { FrameModel } from '../model/board.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import type { ScreenSource } from '../shared/published.ts';
import { savedText } from './dateText.ts';
import { PictureLayer } from './PictureLayer.tsx';
import { pictureScale, type Size, screenSpot } from './pictureSpot.ts';
import { screenLabel } from './screenLabel.ts';
import { sandboxOf } from './screenOrigin.ts';
import { picks, type ShieldKind } from './tools.ts';
import { usePictureHover } from './usePictureHover.ts';

interface Props {
  frame: FrameModel;
  source: ScreenSource | undefined;
  width: number;
  height: number;
  /** Its number among the screens that read alike. */
  nth: number | undefined;
  open: boolean;
  /** What's over the page, if anything, and so what a click on it does. */
  shield: ShieldKind | null;
  /** A short message on the screen, such as why it can't be inspected. */
  notice: string | null;
  register: (screenId: string, frame: HTMLIFrameElement | null) => void;
  /** A click on the shield, at a point in the screen's px. */
  onShield: (screenId: string, kind: ShieldKind, at: { x: number; y: number }) => void;
  /** The screen's frame finished loading a page. */
  onFrameLoad: (screenId: string) => void;
  /** A saved picture's recorded elements once read, the one picked on it, and the board's zoom to draw them at. */
  elements: ElementSnapshot[] | null;
  picked: ElementSnapshot | null;
  zoom: number;
  /** The pointer is over a picture that has elements: read them if they haven't been. */
  onWake: (screenId: string) => void;
}

function Label({ frame, source, width, height, nth }: Pick<Props, 'frame' | 'source' | 'width' | 'height' | 'nth'>) {
  const label = screenLabel(frame, source, { width, height }, nth);
  return (
    <div className="device-label" title={label.path ?? label.name}>
      {label.tags.map((t) => (
        <span key={t.kind} className={`device-${t.kind}`}>
          {t.text}
        </span>
      ))}
      <span className={label.isVariant ? 'variant-name' : 'device-name'}>{label.name}</span>
      {label.path && <span className="device-path">{label.path}</span>}
      {label.note && (
        <span className="device-note" title={label.note.text}>
          {label.note.tag}
          <span className="visually-hidden">: {label.note.text}</span>
        </span>
      )}
      <span className="device-meta">{label.size}</span>
    </div>
  );
}

function Page({
  frame,
  source,
  register,
  onFrameLoad,
  layer,
}: Pick<Props, 'frame' | 'source' | 'register' | 'onFrameLoad'> & { layer: ReactNode }) {
  const ref = (el: HTMLIFrameElement | null) => register(frame.id, el);
  const onLoad = () => onFrameLoad(frame.id);
  if (source?.kind === 'live') {
    return (
      <iframe
        ref={ref}
        src={source.url}
        title={`${frame.path} (live page)`}
        sandbox={sandboxOf(source, location.origin) ?? ''}
        loading="lazy"
        referrerPolicy="no-referrer"
        onLoad={onLoad}
      />
    );
  }
  if (source?.kind === 'draft') {
    return (
      <iframe
        ref={ref}
        src={source.file}
        title={`${frame.path} (draft)`}
        sandbox={sandboxOf(source, location.origin) ?? ''}
        loading="lazy"
        onLoad={onLoad}
      />
    );
  }
  if (source?.kind === 'image') {
    return (
      <div className="device-picture">
        <img
          src={source.file}
          width={source.width}
          height={source.height}
          alt={`${frame.path} as it was saved`}
          draggable={false}
        />
        {layer}
      </div>
    );
  }
  return <p className="device-none">{source?.why ?? 'This screen wasn’t published.'}</p>;
}

const SHIELD_TEXT: Record<ShieldKind, { title: string; label: (name: string) => string }> = {
  open: { title: 'Click to use this screen', label: (name) => `Use ${name}` },
  why: { title: 'This screen can’t be inspected: click to see why', label: (name) => `Why ${name} can’t be inspected` },
  comment: { title: 'Click to comment on this spot', label: (name) => `Comment on ${name}` },
  // From the keyboard there's no point to aim, so the label says where it acts.
  pick: {
    title: 'Click an element to inspect it',
    label: (name) => `Inspect the element in the middle of ${name}`,
  },
  'pick-comment': {
    title: 'Click an element to comment on it',
    label: (name) => `Comment on the element in the middle of ${name}`,
  },
};

/** One screen: its label, its page, and the shield that lets the board be panned over it until it's opened. */
export const ScreenView = memo(function ScreenView(props: Props) {
  const { frame, source, width, height, open, shield, notice } = props;
  const name = screenLabel(frame, source, { width, height }, props.nth).name;
  const screen: Size = { width, height };
  const picture: Size = source?.kind === 'image' ? source : screen;
  const hover = usePictureHover({
    active: picks(shield),
    elements: props.elements,
    screen,
    picture,
    wake: () => props.onWake(frame.id),
  });
  const onShieldClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (!shield) return;
    // The shield covers the screen, drawn at the board's zoom: back to the screen's own px.
    // From the keyboard there's no point: the middle, then.
    const at =
      e.detail === 0
        ? { x: width / 2, y: height / 2 }
        : screenSpot({ x: e.clientX, y: e.clientY }, e.currentTarget.getBoundingClientRect(), screen);
    props.onShield(frame.id, shield, at);
  };
  const layer = (hover.hovered || props.picked) && (
    <PictureLayer
      hovered={hover.hovered}
      selected={props.picked}
      scale={pictureScale(screen, picture)}
      screen={screen}
      zoom={props.zoom}
    />
  );
  return (
    <div
      className={`device${open ? ' is-open' : ''}`}
      data-screen-id={frame.id}
      style={{ left: frame.x, top: frame.y, width, height }}
    >
      <Label frame={frame} source={source} width={width} height={height} nth={props.nth} />
      <Page frame={frame} source={source} register={props.register} onFrameLoad={props.onFrameLoad} layer={layer} />
      {shield && (
        <button
          type="button"
          className={`shield is-${shield}`}
          title={SHIELD_TEXT[shield].title}
          aria-label={SHIELD_TEXT[shield].label(name)}
          onClick={onShieldClick}
          {...hover.handlers}
        />
      )}
      {notice && (
        <p className="device-notice" role="status">
          {notice}
        </p>
      )}
      {open && <p className="device-aside is-hint">Esc or click outside to leave</p>}
      {source?.kind === 'image' && <p className="device-aside">{savedText(source.capturedAt)}</p>}
    </div>
  );
});
