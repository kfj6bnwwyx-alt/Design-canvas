// What the page's stylesheets are now, as one short string (rootWatch.ts): which are there, in order, and which are
// disabled. `sheet.disabled = true` changes no element, so no observer says it; a sheet put in outside the head, or one
// whose `<style>` was rewritten (a new sheet object), differs here too. Only the sheet lists are read, never a rule.

import { isOwnSheet } from './embedShield.ts';

export class SheetSignature {
  private readonly ids = new WeakMap<CSSStyleSheet, number>();
  private next = 0;

  constructor(private readonly doc: Document) {}

  private idOf(sheet: CSSStyleSheet): number {
    let id = this.ids.get(sheet);
    if (id === undefined) {
      id = this.next++;
      this.ids.set(sheet, id);
    }
    return id;
  }

  read(): string {
    const all = [...Array.from(this.doc.styleSheets), ...(this.doc.adoptedStyleSheets ?? [])];
    return all
      .filter((s) => !isOwnSheet(s))
      .map((s) => `${this.idOf(s)}${s.disabled ? '-' : ''}`)
      .join(' ');
  }
}
