// A screen can be much taller than the device it shows, and a `100vh` hero would stretch with it. So that a page looks
// as it does on the device, its window units are rewritten to the device's height, in the page's own stylesheets and
// inline styles. Nothing is written to source, and a reload starts afresh.

const UNIT = /(?<![\w#./-])(-?\d*\.?\d+)([sld]?(?:vh|vmin|vmax))\b/gi;
/** How long a burst of DOM changes is gathered up before looking for new styles. */
const SETTLE = 50;

/** `value` with its window units in px, for a window of this size. URLs can contain anything, so they're left alone. */
export function pinWindowUnits(value: string, height: number, width: number): string {
  if (value.includes('url(')) return value;
  return value.replace(UNIT, (_match, amount: string, unit: string) => {
    const name = unit.toLowerCase();
    const whole = name.endsWith('vh')
      ? height
      : name.endsWith('vmin')
        ? Math.min(height, width)
        : Math.max(height, width);
    return `${Math.round(Number(amount) * whole) / 100}px`;
  });
}

const hasWindowUnits = (value: string) => pinWindowUnits(value, 0, 0) !== value;

function styleRules(rules: CSSRuleList): CSSStyleDeclaration[] {
  return Array.from(rules).flatMap((rule) => [
    ...('style' in rule ? [rule.style as CSSStyleDeclaration] : []),
    ...('cssRules' in rule ? styleRules(rule.cssRules as CSSRuleList) : []),
  ]);
}

export class WindowUnits {
  // What each property said and what it was changed to, so that a new device starts from the original.
  private readonly written = new WeakMap<CSSStyleDeclaration, Map<string, { from: string; to: string }>>();
  // The height each stylesheet was last rewritten for and how many rules it had, as scripts add rules as they go.
  private readonly seen = new WeakMap<CSSStyleSheet, string>();
  private height: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Not restarted by each change, or a page animating its inline styles would keep this waiting forever.
    const later = () => {
      this.timer ??= setTimeout(() => {
        this.timer = undefined;
        this.apply();
      }, SETTLE);
    };
    new MutationObserver(later).observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style'],
    });
    // A linked stylesheet has no rules to read until it loads, and `load` doesn't bubble.
    document.addEventListener('load', later, true);
  }

  /** Make the page's window units this many px tall, now and for styles that arrive later. */
  pin(height: number): void {
    this.height = height;
    this.apply();
  }

  private apply(): void {
    const { height } = this;
    if (height === null) return;
    for (const sheet of [...Array.from(document.styleSheets), ...document.adoptedStyleSheets]) {
      try {
        const state = `${height}:${sheet.cssRules.length}`;
        if (this.seen.get(sheet) === state) continue;
        this.seen.set(sheet, state);
        for (const style of styleRules(sheet.cssRules)) this.rewrite(style, height);
      } catch {
        // Another origin's stylesheet can't be read, so its units stay as they are.
      }
    }
    for (const el of document.querySelectorAll<HTMLElement>('[style]')) this.rewrite(el.style, height);
  }

  private rewrite(style: CSSStyleDeclaration, height: number): void {
    const known = this.written.get(style) ?? new Map<string, { from: string; to: string }>();
    for (const prop of Array.from(style)) {
      const value = style.getPropertyValue(prop);
      const entry = known.get(prop);
      // Anything but what was last written here is the page's own newer value.
      const from = entry?.to === value ? entry.from : value;
      if (!hasWindowUnits(from)) continue;
      const pinned = pinWindowUnits(from, height, window.innerWidth);
      if (pinned !== value) style.setProperty(prop, pinned, style.getPropertyPriority(prop));
      // Read back: the browser may tidy it, as with `calc()`.
      known.set(prop, { from, to: style.getPropertyValue(prop) });
    }
    if (known.size) this.written.set(style, known);
  }
}
