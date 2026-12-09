import { describe, expect, it } from 'vitest';
import { AnnouncementReader, announcedAddress, announcedAddresses, candidatesFor } from './devAddress.ts';

const at = (output: string) => {
  const found = announcedAddress(output);
  return found && `${found.protocol}//${found.hostname ?? '*'}:${found.port}`;
};

describe('announcedAddress', () => {
  it("reads Vite's Local line, through its colours", () => {
    const vite = [
      '\u001b[32m\u001b[1mVITE\u001b[22m v5.4.0\u001b[39m  \u001b[2mready in \u001b[0m\u001b[1m312\u001b[22m\u001b[2m\u001b[0m ms\u001b[22m',
      '',
      '  \u001b[32m➜\u001b[39m  \u001b[1mLocal\u001b[22m:   \u001b[36mhttp://localhost:\u001b[1m5174\u001b[22m/\u001b[39m',
      '  \u001b[32m➜\u001b[39m  \u001b[1mNetwork\u001b[22m: \u001b[2muse \u001b[22m\u001b[1m--host\u001b[22m\u001b[2m to expose\u001b[22m',
    ].join('\n');
    expect(at(vite)).toBe('http://localhost:5174');
  });

  it("reads Next's, and skips the network address on another machine", () => {
    const next =
      '   ▲ Next.js 15.0.3\n   - Local:        http://localhost:3001\n   - Network:      http://192.168.1.20:3001\n';
    expect(at(next)).toBe('http://localhost:3001');
    expect(at('  ➜  Network: http://192.168.1.20:5174/\n')).toBeNull();
  });

  it('reads Astro, Angular and plain servers', () => {
    expect(at(' ┃ Local    http://localhost:4321/\n ┃ Network  use --host to expose')).toBe('http://localhost:4321');
    expect(at('** Angular Live Development Server is listening on localhost:4200, open your browser **')).toBe(
      'http://localhost:4200',
    );
    expect(at('Available on:\n  http://127.0.0.1:8080\n  http://192.168.1.20:8080')).toBe('http://127.0.0.1:8080');
    expect(at('Server listening on port 3000')).toBe('http://*:3000');
    expect(at('Listening on :8000')).toBe('http://*:8000');
  });

  it('reads IPv6 and every-interface addresses', () => {
    expect(at('Local: http://[::1]:5174/')).toBe('http://[::1]:5174');
    expect(at('Listening on http://0.0.0.0:8080')).toBe('http://*:8080');
    expect(at('Listening on http://[::]:8080')).toBe('http://*:8080');
    expect(at('Local: https://localhost:5174/')).toBe('https://localhost:5174');
  });

  it('never takes an address off this machine', () => {
    expect(at('Local: http://evil.example:5174/')).toBeNull();
    expect(at('Local: http://localhost.evil.example:5174/')).toBeNull();
    expect(at('Local: http://127.0.0.1.evil.example:5174/')).toBeNull();
    expect(at('Local: http://user@localhost:5174/')).toBeNull();
    expect(at('Local: http://10.0.0.1:5174/')).toBeNull();
  });

  it('prefers the announcement to an address in an error or a request log', () => {
    const output = [
      'http proxy error: /api ECONNREFUSED http://localhost:8000',
      'GET http://localhost:9999/thing',
      '  ➜  Local:   http://localhost:5174/',
    ].join('\n');
    expect(at(output)).toBe('http://localhost:5174');
    expect(at('[vite] http proxy error at http://localhost:8000/api')).toBeNull();
  });

  it('takes the first announcement', () => {
    expect(at('Local: http://localhost:5174/\nLocal: http://localhost:5175/')).toBe('http://localhost:5174');
  });

  it('ignores ports that cannot be', () => {
    expect(at('Local: http://localhost:0/')).toBeNull();
    expect(at('Local: http://localhost:70000/')).toBeNull();
    expect(at('Listening on port 99999')).toBeNull();
  });

  it('finds nothing in output without an address', () => {
    expect(at('')).toBeNull();
    expect(at('compiling…\nready')).toBeNull();
  });
});

describe('more announcements', () => {
  it("reads Phoenix's address without a scheme", () => {
    expect(at('[info] Running MyAppWeb.Endpoint with Bandit 1.5.0 at 127.0.0.1:4000 (http)')).toBe(
      'http://127.0.0.1:4000',
    );
  });

  it('takes a name under .localhost, which is this machine by definition, and nothing that only starts like one', () => {
    expect(at('  ➜  Local:   http://app.localhost:5174/')).toBe('http://app.localhost:5174');
    expect(at('Local: http://localhost.evil.example:5174/')).toBeNull();
    expect(at('Local: http://evil.example/.localhost:5174/')).toBeNull();
  });

  it('takes IPv4 written as IPv6', () => {
    expect(at('Listening on http://[::ffff:127.0.0.1]:3000')).toBe('http://127.0.0.1:3000');
    expect(at('Listening on http://[::ffff:10.0.0.1]:3000')).toBeNull();
  });

  it('reads an announcement whose page has a word like error in it', () => {
    expect(at('  ➜  Local:   http://localhost:5174/error-demo/')).toBe('http://localhost:5174');
  });
});

describe('announcedAddresses', () => {
  it('lists every server a script announces, once each', () => {
    const output =
      '[api] API server listening on port 8787\n[web]   ➜  Local:   http://localhost:5174/\n[web] Local: http://localhost:5174/';
    const all = announcedAddresses(output).map((a) => `${a.hostname ?? '*'}:${a.port}`);
    expect(all).toEqual(['*:8787', 'localhost:5174']);
  });
});

describe('candidatesFor', () => {
  const target = new URL('http://localhost:5173/en/');
  const found = (output: string, at = target) => {
    const a = announcedAddress(output);
    if (!a) throw new Error('nothing found');
    return candidatesFor(a, at);
  };
  const hrefs = (c: ReturnType<typeof candidatesFor>) => ('urls' in c ? c.urls.map((u) => u.href) : c);

  it('is where the app came up, on the target host when it answers everywhere', () => {
    expect(hrefs(found('Local: http://localhost:5174/'))).toEqual(['http://localhost:5174/']);
    expect(hrefs(found('Listening on port 5174'))).toEqual(['http://localhost:5174/']);
    expect(hrefs(found('Local: http://[::1]:5174/'))).toEqual(['http://[::1]:5174/']);
  });

  it("on the target's port, is the other names this machine goes by", () => {
    expect(hrefs(found('Local: http://localhost:5173/'))).toEqual(['http://127.0.0.1:5173/', 'http://[::1]:5173/']);
    expect(hrefs(found('Local: http://[::1]:5173/', new URL('http://127.0.0.1:5173/')))).toEqual([
      'http://[::1]:5173/',
    ]);
  });

  it("isn't followed to another protocol, but says where it is", () => {
    expect(found('Local: https://localhost:5174/')).toEqual({ elsewhere: 'https://localhost:5174/' });
  });
});

describe('AnnouncementReader', () => {
  const read = (chunks: string[]) => {
    const reader = new AnnouncementReader();
    for (const chunk of chunks) reader.push(chunk);
    return reader.found.map((a) => `${a.hostname ?? '*'}:${a.port}`);
  };

  it('finds an announcement after any amount of output, as a monorepo build prints', () => {
    const noise = Array.from({ length: 2000 }, (_, i) => `@app/pkg-${i}:build: compiled ${i} modules`).join('\n');
    expect(noise.length).toBeGreaterThan(64 * 1024);
    expect(read([noise, '\n', '  ➜  Local:   http://localhost:5174/\n'])).toEqual(['localhost:5174']);
  });

  it('reads a line cut anywhere between chunks, colours and all', () => {
    const line =
      '  \u001b[32m➜\u001b[39m  \u001b[1mLocal\u001b[22m:   \u001b[36mhttp://localhost:\u001b[1m5174\u001b[22m/\u001b[39m\n';
    for (let at = 0; at <= line.length; at++)
      expect(read([line.slice(0, at), line.slice(at)])).toEqual(['localhost:5174']);
  });

  it('keeps labelled announcements ahead of plain addresses, whichever came first', () => {
    expect(read(['Available on:\n  http://127.0.0.1:8080\n', 'Server listening on port 3000\n'])).toEqual([
      '*:3000',
      '127.0.0.1:8080',
    ]);
  });

  it('bounds a line that never ends, and what it remembers', () => {
    const reader = new AnnouncementReader();
    for (let i = 0; i < 100; i++) reader.push('x'.repeat(100_000));
    reader.push('\nLocal: http://localhost:5174/\n');
    for (let i = 0; i < 500; i++) reader.push(`Local: http://localhost:${10000 + i}/\n`);
    expect(reader.found.length).toBeLessThanOrEqual(64);
    expect(reader.found[0].port).toBe(5174);
  });

  it('reads a last line with no line break once the output ends', () => {
    const reader = new AnnouncementReader();
    reader.push('Local: http://localhost:5174/');
    expect(reader.found).toEqual([]);
    reader.end();
    expect(reader.found.map((a) => a.port)).toEqual([5174]);
  });
});

describe('a line long with colour codes', () => {
  const codes = '\u001b[1m\u001b[22m'.repeat(2500);
  const line = `${codes}  ➜  Local:   http://localhost:5174/\n`;

  it('is read for its address, whole or cut anywhere', () => {
    expect(line.length).toBeGreaterThan(16 * 1024);
    const read = (pieces: string[]) => {
      const reader = new AnnouncementReader();
      for (const piece of pieces) reader.push(piece);
      return reader.found.map((a) => a.port);
    };
    expect(read([line])).toEqual([5174]);
    for (const at of [1, 9000, 17_000, line.length - 5])
      expect(read([line.slice(0, at), line.slice(at)])).toEqual([5174]);
  });
});
