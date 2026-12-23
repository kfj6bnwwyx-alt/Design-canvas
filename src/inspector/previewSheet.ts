// The one constructed sheet the canvas shows token values through (SPEC.md, "Tokens"), registered as its own so a
// snapshot leaves it out. It holds two fixed rules, for the root and for the body, and each token is set on one as a
// property: a value is never joined into rule text, so one that doesn't parse can only fail itself.

import { markOwnSheet } from './embedShield.ts';

/** What the two rules are. The body's selector is made heavy, so it wins over a page's own heavier body rule. */
const RULES = ':root {} body:not(#canvas-no-such-id) {}';

/** The tokens written for one rule of the sheet, with what has been written, so what hasn't changed is left alone. */
interface Written {
  style: CSSStyleDeclaration;
  forced: Map<string, string>;
}

function write({ style, forced }: Written, next: ReadonlyMap<string, string>): void {
  for (const name of forced.keys()) if (!next.has(name)) style.removeProperty(name);
  for (const [name, value] of next) {
    if (forced.get(name) !== value) {
      style.removeProperty(name);
      style.setProperty(name, value, 'important');
    }
  }
}

export class PreviewSheet {
  private sheet: CSSStyleSheet | null = null;
  private root: Written | null = null;
  private body: Written | null = null;

  constructor(private readonly doc: Document) {}

  /** Whether the browser keeps `value` as the token's value, tried on the root's rule and taken off again. */
  accepts(name: string, value: string): boolean {
    if (!this.open() || !this.root) return false;
    const { style, forced } = this.root;
    style.removeProperty(name);
    style.setProperty(name, value, 'important');
    const kept = !!style.getPropertyValue(name);
    style.removeProperty(name);
    // What was written for the token is gone with it, so the next write puts it again.
    forced.delete(name);
    return kept;
  }

  /** Writes what the root and body are to show, and keeps the sheet on the page while there is anything to show. */
  show(root: ReadonlyMap<string, string>, body: ReadonlyMap<string, string>): void {
    if (this.open()) {
      for (const [rule, next] of [
        [this.root, root],
        [this.body, body],
      ] as const) {
        if (!rule) continue;
        write(rule, next);
        rule.forced = new Map(next);
      }
    }
    this.adopt(root.size > 0 || body.size > 0);
  }

  /** Puts the sheet back where the page has dropped it (a page that sets its own `adoptedStyleSheets`), or takes it off. */
  private adopt(wanted: boolean): void {
    const adopted = this.doc.adoptedStyleSheets ?? [];
    const { sheet } = this;
    if (!sheet || adopted.includes(sheet) === wanted) return;
    this.doc.adoptedStyleSheets = wanted ? [...adopted, sheet] : adopted.filter((s) => s !== sheet);
  }

  private open(): boolean {
    if (this.sheet) return true;
    try {
      const sheet = new (this.doc.defaultView ?? window).CSSStyleSheet();
      sheet.replaceSync(RULES);
      markOwnSheet(sheet);
      const [root, body] = Array.from(sheet.cssRules) as CSSStyleRule[];
      this.root = { style: root.style, forced: new Map() };
      this.body = { style: body.style, forced: new Map() };
      this.sheet = sheet;
    } catch {
      // A browser without constructed sheets shows no token preview.
      return false;
    }
    return true;
  }
}
