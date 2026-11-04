import type { ThemeSwitch } from '../shared/context.ts';

type Switch = Exclude<ThemeSwitch, { kind: 'media' }>;

/**
 * The canvas's theme override on <html>: the app's own class or attribute,
 * set for the preview and put back exactly as it was on `null`.
 */
export class ThemeOverride {
  private original: { has: boolean; value: string | null } | null = null;

  set(theme: Switch, value: string | null): void {
    if (theme.kind === 'class') this.setClass(theme.className, value);
    else this.setAttribute(theme.name, value);
    if (value === null) this.original = null;
  }

  private setClass(name: string, value: string | null): void {
    const html = document.documentElement;
    if (!this.original) this.original = { has: html.classList.contains(name), value: null };
    const on = value === null ? this.original.has : value === name;
    html.classList.toggle(name, on);
  }

  private setAttribute(name: string, value: string | null): void {
    const html = document.documentElement;
    if (!this.original) this.original = { has: html.hasAttribute(name), value: html.getAttribute(name) };
    const restore = value === null;
    if (restore && !this.original.has) html.removeAttribute(name);
    else html.setAttribute(name, (restore ? this.original.value : value) ?? '');
  }
}
