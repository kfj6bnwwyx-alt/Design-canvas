/**
 * One `--also` value: a script of package.json, and after a last `@` the local port to wait for before the app starts
 * (`api@4000`). Only digits are read as a port, so a name with an `@` elsewhere is still a name.
 */
export interface AlsoValue {
  script: string;
  port: number | null;
}

/** An address where only a port was wanted: `api@localhost:4000`, `api@127.0.0.1`, or nothing after the `@`. */
const ADDRESS_NOT_PORT = /@(?:(?:localhost|[\d.]+|\[[0-9a-f:]*\])(?::\d*)?|:\d*)?$/i;

export function parseAlso(value: string): AlsoValue | { problem: string } {
  const [, script, digits] = /^(.+)@(\d+)$/s.exec(value) ?? [];
  if (digits !== undefined) {
    const port = Number(digits);
    if (port >= 1 && port <= 65535) return { script, port };
  } else if (!ADDRESS_NOT_PORT.test(value)) {
    return { script: value, port: null };
  }
  return { problem: `--also ${value}: after the @ goes a local port from 1 to 65535, such as api@4000` };
}

/** Each script once, in the order first named, with the port any of its mentions gave (the last one). */
export function alsoValues(values: string[]): AlsoValue[] {
  const byScript = new Map<string, number | null>();
  for (const value of values) {
    const parsed = parseAlso(value);
    if ('problem' in parsed) continue;
    byScript.set(parsed.script, parsed.port ?? byScript.get(parsed.script) ?? null);
  }
  return [...byScript].map(([script, port]) => ({ script, port }));
}
