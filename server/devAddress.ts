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

const MAX_LINE = 1000;
/** Of a line still coming in, colours taken out: past this it's not an announcement, and isn't kept. */
const MAX_RAW_LINE = 8 * 1024;
/** Servers a script announces past this many are its log, not its servers. */
const MAX_FOUND = 64;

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

/** A line worth reading, without the escapes and control characters that would hide what's in it; null if not. */
function cleanLine(raw: string): string | null {
  const line = raw.replace(ESCAPES, '').replace(CONTROLS, '').slice(0, MAX_LINE);
  return line.trim() && !NOT_ANNOUNCING.test(line.replace(WHOLE_URLS, '')) ? line : null;
}

/**
 * A line still coming in, kept within bounds: past them its colour codes are taken out first (a complete one goes; one
 * cut off at the end stays, to be finished by what comes next), so a long run of them doesn't push its text out.
 */
function capped(carry: string): string {
  return carry.length > MAX_RAW_LINE ? carry.replace(ESCAPES, '').slice(0, MAX_RAW_LINE) : carry;
}

const key = (a: Announced) => `${a.protocol}//${a.hostname ?? '*'}:${a.port}`;

/**
 * Every address on this machine a script's output announces, read as it comes, however much there is: those on lines
 * that say they're serving first (the first on each line, as `Loopback: http://localhost:8080/, http://[::1]:8080/`
 * names one server twice), then any on a line of its own (`http-server` puts its label on the line above), each once.
 * A script can start several servers (`concurrently`), so which is the app is for the caller to find out.
 */
export class AnnouncementReader {
  /** The start of a line still coming in. */
  private carry = '';
  private readonly labelled = new Map<string, Announced>();
  private readonly plain = new Map<string, Announced>();

  push(text: string): void {
    const lines = (this.carry + text).split(/\r?\n|\r/);
    this.carry = capped(lines.pop() ?? '');
    for (const line of lines) this.read(line);
  }

  /** The output has ended: its last line, with no line break, is read too. */
  end(): void {
    this.read(this.carry);
    this.carry = '';
  }

  get found(): Announced[] {
    const all = new Map([...this.labelled, ...this.plain]);
    return [...all.values()];
  }

  private read(raw: string): void {
    const line = cleanLine(raw);
    if (!line || this.labelled.size + this.plain.size >= MAX_FOUND) return;
    const labelled = ANNOUNCING.test(line);
    const found = labelled ? (fromUrls(line)[0] ?? fromWords(line)) : fromUrls(line)[0];
    if (!found) return;
    const into = labelled ? this.labelled : this.plain;
    if (!this.labelled.has(key(found)) && !this.plain.has(key(found))) into.set(key(found), found);
  }
}

/** Every address `output` announces, as `AnnouncementReader` reads it. */
export function announcedAddresses(output: string): Announced[] {
  const reader = new AnnouncementReader();
  reader.push(output);
  reader.end();
  return reader.found;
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
