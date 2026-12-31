/**
 * The servers this person is running, each with the folder its process was started from: how `canvas` with no address
 * finds this folder's app. Asked of the system (`lsof` on macOS, `/proc` on Linux), never of the project, and nothing
 * of anyone else's. Null where the system can't say.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';

export interface Listening {
  pid: number;
  port: number;
  /** The address it listens on: `*` for every one, else as written (`127.0.0.1`, `::1`). */
  hostname: string;
  folder: string;
}

interface Ran {
  code: number | null;
  stdout: string;
  stderr?: string;
}

/** What is asked of the machine, so a test can answer for it. */
export interface Machine {
  platform: NodeJS.Platform;
  uid: number;
  /** Null when `lsof` can't be run. */
  lsof: (args: string[]) => Promise<Ran | null>;
  readFile: (file: string) => Promise<string>;
  readdir: (dir: string) => Promise<string[]>;
  readlink: (file: string) => Promise<string>;
}

/** The longest the whole question may take. */
const LIMIT = 2000;

/** By its path, which a PATH made by another program may not hold. */
const LSOF = '/usr/sbin/lsof';

const realMachine: Machine = {
  platform: process.platform,
  uid: process.getuid?.() ?? -1,
  lsof: (args) =>
    new Promise((resolve) => {
      execFile(LSOF, args, { timeout: LIMIT, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
        const code = error ? error.code : 0;
        resolve(typeof code === 'number' ? { code, stdout, stderr } : null);
      });
    }),
  readFile: (file) => fs.readFile(file, 'utf8'),
  readdir: (dir) => fs.readdir(dir),
  readlink: (file) => fs.readlink(file),
};

/** `lsof -F` output: a `p<pid>` line, then the fields asked for of each of its files. */
function namesByPid(stdout: string): [number, string][] {
  const found: [number, string][] = [];
  let pid = 0;
  for (const line of stdout.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    else if (line.startsWith('n')) found.push([pid, line.slice(1)]);
  }
  return found;
}

/** `*:5173`, `127.0.0.1:4000` or `[::1]:5173`. */
function addressOf(name: string): { hostname: string; port: number } | null {
  const at = /^(.*):(\d+)$/.exec(name);
  return at && { hostname: at[1].replace(/^\[|\]$/g, ''), port: Number(at[2]) };
}

/** `lsof` exits with 1 both when nothing matches and when it fails: only a failure says why. */
const failed = (ran: Ran | null): ran is null => !ran || (!ran.stdout && !!ran.stderr) || (ran.code ?? 2) > 1;

async function fromLsof({ lsof, uid }: Machine): Promise<Listening[] | null> {
  const ports = await lsof(['-w', '-a', '-u', String(uid), '-iTCP', '-sTCP:LISTEN', '-P', '-n', '-F', 'pn']);
  if (failed(ports)) return null;
  const sockets = namesByPid(ports.stdout);
  if (!sockets.length) return [];
  const pids = [...new Set(sockets.map(([pid]) => pid))].join(',');
  const cwds = await lsof(['-w', '-a', '-p', pids, '-d', 'cwd', '-F', 'pn']);
  if (failed(cwds)) return null;
  const folders = new Map(namesByPid(cwds.stdout));
  return sockets.flatMap(([pid, name]) => {
    const address = addressOf(name);
    const folder = folders.get(pid);
    return address && folder ? [{ pid, ...address, folder }] : [];
  });
}

/** An address as `/proc/net/tcp` writes it: hex, each four bytes backwards. */
function procAddress(hex: string): string {
  const bytes = (hex.match(/.{8}/g) ?? []).flatMap((word) => (word.match(/../g) ?? []).reverse());
  if (bytes.every((b) => b === '00')) return '*';
  if (bytes.length === 4) return bytes.map((b) => Number.parseInt(b, 16)).join('.');
  const groups = bytes.join('').match(/.{4}/g) ?? [];
  const short = groups.map((g) => g.replace(/^0{1,3}/, '').toLowerCase()).join(':');
  return short === '0:0:0:0:0:0:0:1' ? '::1' : short;
}

/** This person's listening sockets in one of the tables, by inode. */
function procSockets(table: string, uid: number): [string, { hostname: string; port: number }][] {
  return table
    .split('\n')
    .slice(1)
    .flatMap((line) => {
      const [, local, , state, , , , owner, , inode] = line.trim().split(/\s+/);
      if (state !== '0A' || Number(owner) !== uid) return [];
      const [address, port] = local.split(':');
      return [[inode, { hostname: procAddress(address), port: Number.parseInt(port, 16) }]];
    });
}

/** The sockets one process holds, by inode. Another person's can't be read, and holds none of ours. */
async function inodesOf({ readdir, readlink }: Machine, pid: string): Promise<string[]> {
  const fds = await readdir(`/proc/${pid}/fd`).catch((): string[] => []);
  const links = await Promise.all(fds.map((fd) => readlink(`/proc/${pid}/fd/${fd}`).catch(() => '')));
  return links.flatMap((link) => /^socket:\[(\d+)\]$/.exec(link)?.[1] ?? []);
}

async function fromProc(machine: Machine): Promise<Listening[]> {
  const tables = await Promise.all(['/proc/net/tcp', '/proc/net/tcp6'].map(machine.readFile));
  const sockets = new Map(tables.flatMap((table) => procSockets(table, machine.uid)));
  if (!sockets.size) return [];
  const pids = (await machine.readdir('/proc')).filter((name) => /^\d+$/.test(name));
  const found = await Promise.all(
    pids.map(async (pid) => {
      const held = (await inodesOf(machine, pid)).filter((inode) => sockets.has(inode));
      if (!held.length) return [];
      const folder = await machine.readlink(`/proc/${pid}/cwd`).catch(() => null);
      return folder === null
        ? []
        : held.map((inode) => ({
            pid: Number(pid),
            ...(sockets.get(inode) as { hostname: string; port: number }),
            folder,
          }));
    }),
  );
  return found.flat();
}

function ask(machine: Machine): Promise<Listening[] | null> {
  if (machine.platform === 'darwin') return fromLsof(machine);
  if (machine.platform === 'linux') return fromProc(machine);
  return Promise.resolve(null);
}

/** This person's own servers. Null where the system can't say, or takes too long to. */
export async function listening(machine: Machine = realMachine, limit = LIMIT): Promise<Listening[] | null> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((done) => {
    timer = setTimeout(() => done(null), limit);
  });
  try {
    return await Promise.race([ask(machine).catch(() => null), late]);
  } finally {
    clearTimeout(timer);
  }
}
