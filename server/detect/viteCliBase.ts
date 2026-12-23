// The base a project's dev script gives Vite on its command line (`vite --base /shop/`), which wins over the config's.
// Read from the text of package.json's script and never run.

/** `vite` as a command of its own, not `vitest`, `vite-node` or a folder, and its arguments up to where they end. */
const VITE =
  /(?:^|[\s"'(]|\.bin\/)vite(?=[\s"')]|$)((?:\s+--base(?:=|\s+)(?:"[^"]*"|'[^']*'|[^\s"';&|)]+)|\s+[^\s"';&|)]+)*)/g;
const BASE = /\s--base(?:=|\s+)(?:"([^"]*)"|'([^']*)'|(\S+))/;
/** Vite's other commands, which serve no hot updates. */
const NOT_DEV = /\s(?:build|preview|optimize)(?=\s|$)/;
/** A value the shell works out. */
const COMPUTED = /[$`%\\]/;

/** The base the script gives: undefined when it gives none, null when it can't be told (worked out, or two that differ). */
export function cliBaseIn(script: string): string | null | undefined {
  const bases = [...script.matchAll(VITE)]
    .map((m) => m[1])
    .filter((args) => !NOT_DEV.test(args))
    .map((args) => BASE.exec(args))
    .map((m) => m && (m[1] ?? m[2] ?? m[3]));
  const [first] = bases;
  if (first === undefined || first === null) return bases.some((b) => b !== null) ? null : undefined;
  return bases.some((b) => b !== first) || COMPUTED.test(first) ? null : first;
}
