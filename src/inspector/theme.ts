import type { ThemeSwitch } from '../shared/context.ts';

type Switch = Exclude<ThemeSwitch, { kind: 'media' }>;

/**
 * The canvas's theme override on <html>: the app's own class or attribute,
 * set for the preview and put back exactly as it was on `null`.
 */
export class ThemeOverride {
  private original: { has: boolean; value: string | null } | null = null;

  set(theme: Switch, value: string | null): void {
    const html = document.documentElement;
    if (theme.kind === 'class') {
      if (!this.original) this.original = { has: html.classList.contains(theme.className), value: null };
      const on = value === null ? this.original.has : value === theme.className;
      html.classList.toggle(theme.className, on);
    } else {
      if (!this.original) this.original = { has: html.hasAttribute(theme.name), value: html.getAttribute(theme.name) };
      const restore = value === null;
      if (restore && !this.original.has) html.removeAttribute(theme.name);
      else html.setAttribute(theme.name, (restore ? this.original.value : value) ?? '');
    }
    if (value === null) this.original = null;
  }
}
