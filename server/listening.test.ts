import { describe, expect, it } from 'vitest';
import { listening, type Machine } from './listening.ts';

/** `lsof -F pn` for two processes: what each listens on, then where each was started from. */
const LISTENERS = 'p10\nf22\nn*:5173\nf23\nn[::1]:5173\np11\nf5\nn127.0.0.1:4000\n';
const FOLDERS = 'p10\nfcwd\nn/work/shop\np11\nfcwd\nn/work/api\n';

const mac = (answer: (args: string[]) => { code: number | null; stdout: string; stderr?: string } | null): Machine => ({
  platform: 'darwin',
  uid: 501,
  lsof: async (args) => answer(args),
  readFile: async () => '',
  readdir: async () => [],
  readlink: async () => '',
});

const lsof = (listeners: string, folders: string) =>
  mac((args) => ({ code: 0, stdout: args.includes('cwd') ? folders : listeners }));

describe('listening on macOS', () => {
  it('gives each port with the folder its process was started from', async () => {
    expect(await listening(lsof(LISTENERS, FOLDERS))).toEqual([
      { pid: 10, port: 5173, hostname: '*', folder: '/work/shop' },
      { pid: 10, port: 5173, hostname: '::1', folder: '/work/shop' },
      { pid: 11, port: 4000, hostname: '127.0.0.1', folder: '/work/api' },
    ]);
  });

  it('asks only about the person’s own servers', async () => {
    const asked: string[][] = [];
    await listening(
      mac((args) => {
        asked.push(args);
        return { code: 0, stdout: args.includes('cwd') ? FOLDERS : LISTENERS };
      }),
    );
    expect(asked[0]).toContain('-u');
    expect(asked[0]).toContain('501');
  });

  it('finds nothing where lsof found nothing', async () => {
    expect(await listening(mac(() => ({ code: 1, stdout: '' })))).toEqual([]);
  });

  it('is null where lsof is missing or says it failed', async () => {
    expect(await listening(mac(() => null))).toBeNull();
    expect(await listening(mac(() => ({ code: 1, stdout: '', stderr: 'lsof: no' })))).toBeNull();
  });

  it('is null where lsof takes longer than it may', async () => {
    const slow: Machine = { ...mac(() => null), lsof: () => new Promise(() => {}) };
    expect(await listening(slow, 20)).toBeNull();
  });
});

/** /proc/net/tcp as Linux writes it: the address backwards, state 0A for listening. */
const row = (address: string, port: string, state: string, uid: number, inode: number) =>
  `   0: ${address}:${port} 00000000:0000 ${state} 00000000:00000000 00:00000000 00000000  ${uid}        0 ${inode} 1\n`;

const linux = (tcp: string, tcp6: string): Machine => ({
  platform: 'linux',
  uid: 1000,
  lsof: async () => null,
  readFile: async (file) => (file.endsWith('tcp6') ? tcp6 : tcp),
  readdir: async (dir) => {
    if (dir === '/proc') return ['1', '40', '41', 'net'];
    if (dir === '/proc/1/fd') throw new Error('EACCES');
    return ['0', '7'];
  },
  readlink: async (file) => {
    if (file === '/proc/40/fd/7') return 'socket:[111]';
    if (file === '/proc/41/fd/7') return 'socket:[222]';
    if (file === '/proc/40/cwd') return '/work/shop';
    if (file === '/proc/41/cwd') return '/work/api';
    return '/dev/null';
  },
});

describe('listening on Linux', () => {
  const tcp = `header\n${row('00000000', '1435', '0A', 1000, 111)}${row('0100007F', '0FA0', '01', 1000, 111)}${row('0100007F', '1F90', '0A', 0, 222)}`;
  const tcp6 = `header\n${row('00000000000000000000000001000000', '0FA0', '0A', 1000, 222)}`;

  it('reads the listening sockets of this person from /proc', async () => {
    expect(await listening(linux(tcp, tcp6))).toEqual([
      { pid: 40, port: 5173, hostname: '*', folder: '/work/shop' },
      { pid: 41, port: 4000, hostname: '::1', folder: '/work/api' },
    ]);
  });

  it('is null where /proc can’t be read', async () => {
    const broken: Machine = {
      ...linux('', ''),
      readFile: async () => {
        throw new Error('ENOENT');
      },
    };
    expect(await listening(broken)).toBeNull();
  });
});

it('is null on a system it can’t ask', async () => {
  expect(await listening({ ...linux('', ''), platform: 'win32' })).toBeNull();
});
