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

  constructor() {
    this.host = document.createElement('canvas-inspector-overlay');
    this.host.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647';
    const root = this.host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>
      div { position: fixed; box-sizing: border-box; pointer-events: none; display: none; }
      .hover { outline: 1px dashed #4f8cff; background: rgba(79,140,255,.08); }
      .selected { outline: 2px solid #4f8cff; }
      .margin { border-style: solid; border-color: rgba(246,165,80,.35); }
      .padding { border-style: solid; border-color: rgba(120,200,120,.4); }
      .tag { font: 11px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace; color: #fff;
             background: #4f8cff; padding: 0 6px; border-radius: 3px; white-space: nowrap; }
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
    <div class="working"></div><div class="hover"></div><div class="selected"></div><div class="tag"></div>`;
    const q = (c: string) => root.querySelector(`.${c}`) as HTMLElement;
    this.hover = q('hover');
    this.selected = q('selected');
    this.margin = q('margin');
    this.padding = q('padding');
    this.tag = q('tag');
    this.working = q('working');
  }

  /** The element Claude is working on. `data-working` is how a flow can tell, past the closed shadow root. */
  drawWorking(rect: DOMRect | null): void {
    place(this.working, rect);
    this.host.toggleAttribute('data-working', this.working.style.display === 'block');
  }

  mount(): void {
    if (!this.host.isConnected) document.documentElement.appendChild(this.host);
  }

  draw(hovered: Element | null, selected: Element | null): void {
    this.mount();
    place(this.hover, hovered && hovered !== selected ? hovered.getBoundingClientRect() : null);
    if (!selected) {
      for (const el of [this.selected, this.margin, this.padding]) place(el, null);
      this.tagFor(hovered);
      return;
    }
    const r = selected.getBoundingClientRect();
    const cs = getComputedStyle(selected);
    const px = (p: string) => parseFloat(cs.getPropertyValue(p)) || 0;
    const m = [px('margin-top'), px('margin-right'), px('margin-bottom'), px('margin-left')];
    const b = [px('border-top-width'), px('border-right-width'), px('border-bottom-width'), px('border-left-width')];
    const p = [px('padding-top'), px('padding-right'), px('padding-bottom'), px('padding-left')];

    place(this.selected, r);
    place(this.margin, new DOMRect(r.x - m[3], r.y - m[0], r.width + m[1] + m[3], r.height + m[0] + m[2]));
    this.margin.style.borderWidth = m.map((v) => `${Math.max(v, 0)}px`).join(' ');
    place(this.padding, new DOMRect(r.x + b[3], r.y + b[0], r.width - b[1] - b[3], r.height - b[0] - b[2]));
    this.padding.style.borderWidth = p.map((v) => `${v}px`).join(' ');
    this.tagFor(hovered && hovered !== selected ? hovered : selected);
  }

  private tagFor(el: Element | null): void {
    if (!el) {
      place(this.tag, null);
      return;
    }
    const r = el.getBoundingClientRect();
    const text = `${label(el)}  ${Math.round(r.width)}×${Math.round(r.height)}`;
    // Only when it changes: writing the same text again still makes the page lay out and paint, every frame.
    if (this.tag.textContent !== text) this.tag.textContent = text;
    this.tag.style.display = 'block';
    const top = r.y >= 20 ? r.y - 20 : r.bottom + 2;
    this.tag.style.left = `${Math.max(r.x, 0)}px`;
    this.tag.style.top = `${Math.min(Math.max(top, 0), innerHeight - 18)}px`;
  }
}

function place(el: HTMLElement, r: DOMRect | null): void {
  if (!r || (r.width === 0 && r.height === 0)) {
    el.style.display = 'none';
    return;
  }
  el.style.display = 'block';
  el.style.left = `${r.x}px`;
  el.style.top = `${r.y}px`;
  el.style.width = `${r.width}px`;
  el.style.height = `${r.height}px`;
}
