// Which stylesheet is waiting for which to be copied, so that two that import each other don't wait for each other.

export class SheetWaits {
  private readonly on = new Map<string, Set<string>>();

  private reaches(from: string, to: string): boolean {
    const seen = new Set<string>();
    const next = [from];
    for (let url = next.pop(); url !== undefined; url = next.pop()) {
      if (url === to) return true;
      if (seen.has(url)) continue;
      seen.add(url);
      next.push(...(this.on.get(url) ?? []));
    }
    return false;
  }

  /**
   * `sheet` is about to wait for `imported`. False, and nothing noted, when `imported` is itself waiting for `sheet`,
   * directly or through others (or is `sheet`): the import goes back round, and waiting would never end.
   */
  wait(sheet: string, imported: string): boolean {
    if (this.reaches(imported, sheet)) return false;
    const waits = this.on.get(sheet) ?? new Set<string>();
    this.on.set(sheet, waits.add(imported));
    return true;
  }
}
