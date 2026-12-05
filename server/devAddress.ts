/**
 * Where a dev server says it's serving, read from what it prints: Vite's `Local: http://localhost:5174/`, Next's
 * `- Local: http://localhost:3001`, `Listening on port 3000`. The output is a script's, from a project someone may
 * have just cloned, so only an address on this machine is ever taken from it.
 */

export interface Announced {
  protocol: 'http:' | 'https:';
  /** Null when it answers on every interface (`0.0.0.0`, `[::]`, a bare port): reach it by the target's own name. */
  hostname: string | null;
  port: number;
}

/** Where to look for an announced server, given the address the canvas was pointed at; or where it is, if not followed. */
export type Candidates = { urls: URL[] } | { elsewhere: string };

/** Past this a dev server has long since said where it is; what follows is its log. */
export const ANNOUNCEMENT_SPAN = 16 * 1024;
const MAX_LINE = 1000;

// Colours and cursor moves (CSI), and links and titles (OSC), which dev servers' output is full of.
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point
const ESCAPES = /\u001b\[[0-9;?]*[A-Za-z]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)?/g;
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point
const CONTROLS = /[\u0000-\u0008\u000b-\u001f\u007f]/g;

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const EVERYWHERE = new Set(['0.0.0.0', '[::]', '::']);
/** IPv4's loopback written as IPv6, as a server may print it or `URL` rewrite it. */
const MAPPED = new Set(['[::ffff:127.0.0.1]', '[::ffff:7f00:1]']);
/** A name under `.localhost` is this machine by definition (RFC 6761). */
const UNDER_LOCALHOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+localhost$/;

/** A line that's about something going wrong, or a request, rather than where the server is. Read without its URLs. */
const NOT_ANNOUNCING = /error|fail|refused|proxy|warn|\b(?:GET|POST|PUT|PATCH|DELETE|HEAD)\b/i;
/** Words a server uses when it says where it is. */
const ANNOUNCING = /\b(?:local|listening|running|ready|started|serving|available|server)\b|➜/i;

const URLS = /\b(https?):\/\/(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(?::(\d{1,6}))?(?=[/\s'")\]>,]|$)/gi;
/** A URL and its path, which may hold any word. */
const WHOLE_URLS = /\bhttps?:\/\/\S*/gi;
const NAMES = String.raw`localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0|\[::\]|(?:[a-z0-9-]+\.)+localhost`;
/** `listening on localhost:4200`, `at 127.0.0.1:4000 (http)`: an address without its scheme. */
const HOST_PORT = new RegExp(String.raw`\b(?:on|at)\s+(${NAMES}):(\d{1,6})\b(?:\s*\((https?)\))?`, 'i');
const BARE_PORT = /\b(?:listening|running|started|serving)\b.*?\b(?:port\s*:?\s*|on\s+:)(\d{1,6})\b/i;

function hostOf(name: string): string | null | undefined {
  const host = name.toLowerCase();
  if (LOOPBACK.has(host) || UNDER_LOCALHOST.test(host)) return host;
  if (MAPPED.has(host)) return '127.0.0.1';
  if (EVERYWHERE.has(host)) return null;
  return undefined;
}

function announced(protocol: string, name: string, port: number): Announced | null {
  const hostname = hostOf(name);
  if (hostname === undefined || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { protocol: protocol.toLowerCase() === 'https' ? 'https:' : 'http:', hostname, port };
}

const defaultPort = (protocol: string) => (protocol.toLowerCase() === 'https' ? 443 : 80);

function fromUrls(line: string): Announced[] {
  return [...line.matchAll(URLS)]
    .map(([, protocol, name, port]) => announced(protocol, name, port ? Number(port) : defaultPort(protocol)))
    .filter((found) => found !== null);
}

function fromWords(line: string): Announced | null {
  const named = HOST_PORT.exec(line);
  if (named) return announced(named[3] ?? 'http', named[1], Number(named[2]));
  const bare = BARE_PORT.exec(line);
  return bare && announced('http', '0.0.0.0', Number(bare[1]));
}

/** The lines worth reading, without the escapes and control characters that would hide what's in them. */
function cleanLines(output: string): string[] {
  return output
    .slice(0, ANNOUNCEMENT_SPAN)
    .replace(ESCAPES, '')
    .split(/\r?\n|\r/)
    .map((line) => line.replace(CONTROLS, '').slice(0, MAX_LINE))
    .filter((line) => line.trim() && !NOT_ANNOUNCING.test(line.replace(WHOLE_URLS, '')));
}

const key = (a: Announced) => `${a.protocol}//${a.hostname ?? '*'}:${a.port}`;

/** Each address once, in the order first seen. */
function distinct(all: Announced[]): Announced[] {
  const seen = new Map(all.map((a) => [key(a), a] as const).reverse());
  return [...seen.values()].reverse();
}

/**
 * Every address on this machine the output announces, in order: those on lines that say they're serving first (the
 * first on each line, as `Loopback: http://localhost:8080/, http://[::1]:8080/` names one server twice), then any on a
 * line of its own (`http-server` puts its label on the line above). A script can start several servers
 * (`concurrently`), so which is the app is for the caller to find out.
 */
export function announcedAddresses(output: string): Announced[] {
  const lines = cleanLines(output);
  const labelled = lines
    .filter((line) => ANNOUNCING.test(line))
    .map((line) => fromUrls(line)[0] ?? fromWords(line))
    .filter((found) => found !== null);
  const plain = lines.filter((line) => !ANNOUNCING.test(line)).flatMap((line) => fromUrls(line).slice(0, 1));
  return distinct([...labelled, ...plain]);
}

/** The first address announced, or null. */
export function announcedAddress(output: string): Announced | null {
  return announcedAddresses(output)[0] ?? null;
}

const portOf = (url: URL) => Number(url.port) || (url.protocol === 'https:' ? 443 : 80);
const LOOPBACK_NAMES = ['localhost', '127.0.0.1', '[::1]'];

/**
 * Where to look for an announced server. On another port, there. On the target's own port, the target isn't answering
 * (that's why the canvas is looking), so the other names this machine goes by: a server listening only on `::1`
 * doesn't answer at `127.0.0.1`. Another protocol isn't followed: it would need the proxy to trust the dev server's
 * certificate.
 */
export function candidatesFor(found: Announced, target: URL): Candidates {
  const host = found.hostname ?? target.hostname;
  if (found.protocol !== target.protocol) return { elsewhere: `${found.protocol}//${host}:${found.port}/` };
  const at = (name: string) => new URL(`${found.protocol}//${name}:${found.port}/`);
  if (found.port !== portOf(target)) return { urls: [at(host)] };
  if (found.hostname && found.hostname !== target.hostname) return { urls: [at(found.hostname)] };
  return { urls: LOOPBACK_NAMES.filter((name) => name !== target.hostname).map(at) };
}
