/**
 * One `--also` value: a script of package.json, and after a last `@` the local port to wait for before the app starts
 * (`api@4000`), with a path on it that must answer (`api@4000/health`). Only digits are read as a port, so a name with
 * an `@` elsewhere is still a name.
 */
export interface AlsoValue {
  script: string;
  port: number | null;
  /** The path to GET on that port, or null when a connection is all that's waited for. */
  path: string | null;
}

/** An address where only a port was wanted: `api@localhost:4000`, `api@127.0.0.1`, or nothing after the `@`. */
const ADDRESS_NOT_PORT = /@(?:https?:.*|(?:(?:localhost|[\d.]+|\[[0-9a-f:]*\])(?::\d*)?|:\d*)?(?:\/.*)?)$/is;

/** A port followed by a path. The first such `@` is the one, so an `@` in the path is seen and refused. */
const PORT_AND_PATH = /^(.+?)@(\d+)(\/.*)$/s;
const PORT_ONLY = /^(.+)@(\d+)$/s;

const MAX_PATH = 200;
// Printable ASCII, which leaves out spaces and control characters; no `@`, `#` or `\` (which URLs read as `/`).
const PATH_CHARS = /^[!"$-?A-[\]-~]*$/;

const isPath = (path: string) => path.length <= MAX_PATH && !path.startsWith('//') && PATH_CHARS.test(path);

const badPort = (value: string) => ({
  problem: `--also ${value}: after the @ goes a local port from 1 to 65535, such as api@4000`,
});

const badPath = (value: string) => ({
  problem:
    `--also ${JSON.stringify(value)}: after the port goes a path on that port, such as api@4000/health: it starts ` +
    `with one /, has no spaces, @, # or \\, and is at most ${MAX_PATH} characters`,
});

export function parseAlso(value: string): AlsoValue | { problem: string } {
  const [, script, digits, path = null] = PORT_AND_PATH.exec(value) ?? PORT_ONLY.exec(value) ?? [];
  if (digits === undefined) {
    return ADDRESS_NOT_PORT.test(value) ? badPort(value) : { script: value, port: null, path: null };
  }
  const port = Number(digits);
  if (port < 1 || port > 65535) return badPort(value);
  if (path !== null && !isPath(path)) return badPath(value);
  return { script, port, path };
}

/** Each script once, in the order first named, with the port and path of the last mention that gave a port. */
export function alsoValues(values: string[]): AlsoValue[] {
  const byScript = new Map<string, AlsoValue>();
  for (const value of values) {
    const parsed = parseAlso(value);
    if ('problem' in parsed) continue;
    const known = byScript.get(parsed.script);
    byScript.set(parsed.script, parsed.port === null && known ? known : parsed);
  }
  return [...byScript.values()];
}
