import path from 'node:path';
import { parseArgs } from 'node:util';
import { BASE, startCanvas } from './canvas.ts';
import { MCP_PATH } from './mcp.ts';

const USAGE = `Usage: canvas --target <url> [--port 4400] [--project <dir>] [--safe [--allow <path>]...]

  -t, --target   URL of the running dev server to inspect (e.g. http://localhost:5173)
  -p, --port     Port for the canvas (default 4400)
      --project  The app's source folder, read to detect its framework and CSS
                 scale (default: the current folder)
      --safe     Safe mode: refuse the app's writes (POST, PUT, PATCH, DELETE and
                 non-HMR websockets) so clicking around can't change your data
      --allow    With --safe, let writes under this path through (repeatable),
                 e.g. --allow /api/search
      --dev      Develop the canvas itself: shell via Vite with HMR
`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    target: { type: 'string', short: 't' },
    port: { type: 'string', short: 'p', default: '4400' },
    project: { type: 'string', default: '.' },
    safe: { type: 'boolean', default: false },
    allow: { type: 'string', multiple: true, default: [] },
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

const badAllow = values.allow.find((p) => !p.startsWith('/'));
if (badAllow !== undefined || (values.allow.length && !values.safe)) {
  process.stderr.write(
    badAllow !== undefined
      ? `--allow takes a path starting with /: ${badAllow}\n`
      : '--allow only applies with --safe\n',
  );
  process.exit(1);
}

const port = Number(values.port);
const project = path.resolve(values.project);
try {
  await startCanvas({
    target: targetUrl.href,
    port,
    dev: values.dev,
    project,
    safe: values.safe ? { allow: values.allow } : undefined,
    onBlocked: (b) =>
      process.stdout.write(`  Safe mode blocked ${b.kind === 'websocket' ? 'websocket' : b.method} ${b.path}\n`),
  });
} catch (err) {
  const e = err as NodeJS.ErrnoException;
  process.stderr.write(e.code === 'EADDRINUSE' ? `Port ${port} is in use; pass --port.\n` : `${e.stack ?? e}\n`);
  process.exit(1);
}

const safeLine = values.safe
  ? `  Safe    on${values.allow.length ? ` (allowing ${values.allow.join(', ')})` : ''}\n`
  : '';
process.stdout.write(
  `\n  Canvas  http://localhost:${port}${BASE}\n  Target  ${targetUrl.href}\n  Source  ${project}\n${safeLine}` +
    `  MCP     http://localhost:${port}${MCP_PATH}\n` +
    `          connect Claude Code once: claude mcp add --transport http canvas http://localhost:${port}${MCP_PATH}\n\n`,
);
