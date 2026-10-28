import { parseArgs } from 'node:util';
import { BASE, startCanvas } from './canvas.ts';

const USAGE = `Usage: canvas --target <url> [--port 4400]

  -t, --target  URL of the running dev server to inspect (e.g. http://localhost:5173)
  -p, --port    Port for the canvas (default 4400)
      --dev     Develop the canvas itself: shell via Vite with HMR
`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    target: { type: 'string', short: 't' },
    port: { type: 'string', short: 'p', default: '4400' },
    dev: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

const target = values.target ?? positionals[0];
if (values.help || !target) {
  process.stdout.write(USAGE);
  process.exit(values.help ? 0 : 1);
}

let targetUrl: URL;
try {
  targetUrl = new URL(/^https?:\/\//.test(target) ? target : `http://${target}`);
} catch {
  process.stderr.write(`Invalid --target: ${target}\n`);
  process.exit(1);
}

const port = Number(values.port);
try {
  await startCanvas({ target: targetUrl.href, port, dev: values.dev });
} catch (err) {
  const e = err as NodeJS.ErrnoException;
  process.stderr.write(e.code === 'EADDRINUSE' ? `Port ${port} is in use; pass --port.\n` : `${e.stack ?? e}\n`);
  process.exit(1);
}

process.stdout.write(`\n  Canvas  http://localhost:${port}${BASE}\n  Target  ${targetUrl.href}\n\n`);
