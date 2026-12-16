// One copy of each background image in a last-seen snapshot, however many rules and `style` attributes use it: they
// point at a custom property (`var(--canvas-img-0)`) and the copy is written once, on the root, after the page
// (SPEC.md, "Last-seen snapshots"). A custom property is inherited by every open shadow root too.

import { RawCss } from './cssUrls.ts';

export class SharedImages {
  private readonly names = new Map<string, string>();

  /** `copies` are the images as data, by address. */
  constructor(private readonly copies: ReadonlyMap<string, string>) {}

  /** What to write in place of an address's `url()`, if it has a copy; the copy is written out with `style()`. */
  use = (address: string): RawCss | undefined => {
    const copy = this.copies.get(address);
    if (copy === undefined) return undefined;
    let name = this.names.get(address);
    if (name === undefined) {
      name = `--canvas-img-${this.names.size}`;
      this.names.set(address, name);
    }
    return new RawCss(`var(${name})`);
  };

  /** The `<style>` that holds the copies used, or nothing if none was. */
  style(): string {
    if (!this.names.size) return '';
    const rules = [...this.names].map(([address, name]) => `${name}:url("${this.copies.get(address)}")`);
    return `<style data-canvas-images>:root{${rules.join(';')}}</style>`;
  }
}
