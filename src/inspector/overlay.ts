import { TAG_ABOVE, TAG_BELOW, TAG_HEIGHT, tagGoesBelow } from '../shared/tagPlace.ts';
import { label } from './snapshot.ts';

/**
 * Hover and selection boxes drawn in a closed shadow root, so the app's CSS
 * can't reach them and they can't reach the app. The selected element also
 * shows its margin (orange) and padding (green) like browser devtools.
 */
export class Overlay {
  readonly host: HTMLElement;
  private readonly hover: HTMLElement;
  private readonly selected: HTMLElement;
  private readonly margin: HTMLElement;
  private readonly padding: HTMLElement;
  private readonly tag: HTMLElement;
  private readonly working: HTMLElement;
  /** Holds a box per element like the selection, made as they're needed. */
  private readonly similar: HTMLElement;
  private readonly instances: HTMLElement;

  /** Whether a match's outline carries a × that takes it out: the live page's inspector, which can hear it. */
  takeable = false;

  constructor() {
    this.host = document.createElement('canvas-inspector-overlay');
    this.host.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647';
    const root = this.host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>
      div { position: fixed; box-sizing: border-box; pointer-events: none; display: none; }
      .hover { outline: 1px dashed #4f8cff; background: rgba(79,140,255,.08); }
      .similar div { outline: 2px solid #a05cf0; background: rgba(160,92,240,.1); }
      .instances div { position: fixed; display: none; box-sizing: border-box; outline: 2px solid #b79cf5;
             background: rgba(183,156,245,.12); }
      .similar.takeable div::after { content: '\u00d7'; position: absolute; top: -10px; right: -10px; width: 16px;
             height: 16px; border-radius: 50%; background: #7c3bd0; color: #fff; font: 14px/15px sans-serif; text-align: center; }
      .selected { outline: 2px solid #4f8cff; }
      .margin { border-style: solid; border-color: rgba(246,165,80,.35); }
      .padding { border-style: solid; border-color: rgba(120,200,120,.4); }
      .tag { font: 11px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace; color: #fff;
             background: #2f6fe0; padding: 0 6px; border-radius: 3px; white-space: nowrap; }
      .working { overflow: hidden; outline: 1px solid rgba(79,140,255,.55); background: rgba(79,140,255,.08); }
      .working::before { content: ''; position: absolute; inset: 0;
             background: linear-gradient(105deg, transparent 25%, rgba(79,140,255,.4) 50%, transparent 75%);
             animation: sweep 1.6s linear infinite; }
      @keyframes sweep { from { transform: translateX(-100%); } to { transform: translateX(100%); } }
      @media (prefers-reduced-motion: reduce) {
        .working { background: rgba(79,140,255,.18); }
        .working::before { animation: none; display: none; }
      }
    </style>
    <div class="margin"></div><div class="padding"></div>
    <section class="similar"></section><section class="instances"></section><div class="working"></div><div class="hover"></div><div class="selected"></div><div class="tag"></div>`;
    const q = (c: string) => root.querySelector(`.${c}`) as HTMLElement;
    this.hover = q('hover');
    this.selected = q('selected');
    this.margin = q('margin');
    this.padding = q('padding');
    this.tag = q('tag');
    this.working = q('working');
    this.similar = q('similar');
    this.instances = q('instances');
  }

  /** The element Claude is working on, saying whether its mark moved. `data-working` is how a flow can tell, past the closed shadow root. */
  drawWorking(rect: DOMRect | null): boolean {
    if (!place(this.working, rect)) return false;
    this.host.toggleAttribute('data-working', this.working.style.display === 'block');
    return true;
  }

  /**
   * Outline these boxes and no others, saying whether any moved. `data-similar` on the host is how many, for a flow to
   * tell past the closed shadow root.
   */
  drawSimilar(rects: DOMRect[]): boolean {
    this.similar.classList.toggle('takeable', this.takeable);
    return this.outline(this.similar, 'data-similar', rects);
  }

  /** The instances of a component, saying whether any moved; `data-instances` is how many. */
  drawInstances(rects: DOMRect[]): boolean {
    return this.outline(this.instances, 'data-instances', rects);
  }

  private outline(layer: HTMLElement, attribute: string, rects: DOMRect[]): boolean {
    const boxes = layer.children;
    while (boxes.length < rects.length) layer.append(document.createElement('div'));
    let moved = false;
    for (let i = 0; i < boxes.length; i++) if (place(boxes[i] as HTMLElement, rects[i] ?? null)) moved = true;
    const shown = String(rects.length || '');
    if (shown === (this.host.getAttribute(attribute) ?? '')) return moved;
    if (shown) this.host.setAttribute(attribute, shown);
    else this.host.removeAttribute(attribute);
    return true;
  }

  mount(): void {
    if (!this.host.isConnected) document.documentElement.appendChild(this.host);
  }

  /** Draw the boxes, saying whether any of them moved. */
  draw(hovered: Element | null, selected: Element | null): boolean {
    this.mount();
    const hover = place(this.hover, hovered && hovered !== selected ? hovered.getBoundingClientRect() : null);
    if (!selected) {
      const gone = [this.selected, this.margin, this.padding].map((el) => place(el, null));
      return [hover, ...gone, this.tagFor(hovered)].some(Boolean);
    }
    const r = selected.getBoundingClientRect();
    const cs = getComputedStyle(selected);
    const px = (p: string) => parseFloat(cs.getPropertyValue(p)) || 0;
    const m = [px('margin-top'), px('margin-right'), px('margin-bottom'), px('margin-left')];
    const b = [px('border-top-width'), px('border-right-width'), px('border-bottom-width'), px('border-left-width')];
    const p = [px('padding-top'), px('padding-right'), px('padding-bottom'), px('padding-left')];

    const moved = [
      hover,
      place(this.selected, r),
      place(this.margin, new DOMRect(r.x - m[3], r.y - m[0], r.width + m[1] + m[3], r.height + m[0] + m[2])),
      setStyle(this.margin, 'borderWidth', m.map((v) => `${Math.max(v, 0)}px`).join(' ')),
      place(this.padding, new DOMRect(r.x + b[3], r.y + b[0], r.width - b[1] - b[3], r.height - b[0] - b[2])),
      setStyle(this.padding, 'borderWidth', p.map((v) => `${v}px`).join(' ')),
      this.tagFor(hovered && hovered !== selected ? hovered : selected),
    ];
    return moved.some(Boolean);
  }

  private tagFor(el: Element | null): boolean {
    if (!el) return place(this.tag, null);
    const r = el.getBoundingClientRect();
    const text = `${label(el)}  ${Math.round(r.width)}×${Math.round(r.height)}`;
    // Only when it changes: writing the same text again still makes the page lay out and paint, every frame.
    const retext = this.tag.textContent !== text;
    if (retext) this.tag.textContent = text;
    const top = tagGoesBelow(r.y) ? r.bottom + TAG_BELOW : r.y - TAG_ABOVE;
    const moved = [
      setStyle(this.tag, 'display', 'block'),
      setStyle(this.tag, 'left', `${Math.max(r.x, 0)}px`),
      setStyle(this.tag, 'top', `${Math.min(Math.max(top, 0), innerHeight - TAG_HEIGHT)}px`),
    ];
    return retext || moved.some(Boolean);
  }
}

type Prop = 'display' | 'left' | 'top' | 'width' | 'height' | 'borderWidth';
/** What was last written, as written: the browser may give a value back rounded. */
const written = new WeakMap<HTMLElement, Partial<Record<Prop, string>>>();

/** Set one style property, only if it changes; says whether it did. */
function setStyle(el: HTMLElement, prop: Prop, value: string): boolean {
  const was = written.get(el) ?? {};
  if (was[prop] === value) return false;
  was[prop] = value;
  written.set(el, was);
  el.style[prop] = value;
  return true;
}

/** Put a box over `r`, or hide it; says whether that changed anything. */
function place(el: HTMLElement, r: DOMRect | null): boolean {
  if (!r || (r.width === 0 && r.height === 0)) return setStyle(el, 'display', 'none');
  const changed = [
    setStyle(el, 'display', 'block'),
    setStyle(el, 'left', `${r.x}px`),
    setStyle(el, 'top', `${r.y}px`),
    setStyle(el, 'width', `${r.width}px`),
    setStyle(el, 'height', `${r.height}px`),
  ];
  return changed.some(Boolean);
}
