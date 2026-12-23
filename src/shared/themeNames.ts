// Names of a Tailwind 4 theme as `initial` resets them: one (`color-red-500`), a family (`color-red-*`, `radius-*`) or
// all of them (`*`), written without the leading `--`.

/** Whether a reset covers a theme name. */
export const covers = (reset: string, name: string): boolean =>
  reset.endsWith('*') ? name.startsWith(reset.slice(0, -1)) : reset === name;
