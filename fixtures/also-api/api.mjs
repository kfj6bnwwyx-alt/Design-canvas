// A small local API the app needs (e2e/also.spec.ts): `canvas --also api` starts it before the app's own script. It
// says where it is the way a dev server does, which must never be taken for the app's address. It stops itself after a
// while, so that a run that ended badly leaves nothing behind.

import fs from 'node:fs';
import http from 'node:http';

const PORT = 5196;

fs.mkdirSync('.pids', { recursive: true });
fs.writeFileSync('.pids/api', String(process.pid));

// `--warming` listens at once and answers 503 for a few seconds, /health included (`--also warming-api@<port>/health`).
const warmAt = Date.now() + (process.argv.includes('--warming') ? 4000 : 0);

const server = http.createServer((_req, res) => {
  if (Date.now() < warmAt) return res.writeHead(503).end('not ready yet');
  res.writeHead(200, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' }).end('from the API');
});
// `--slow` takes a few seconds to come up, as a real API that connects to its database first does, and `--quiet`
// never says where it is, so only `--also quiet-api@<port>` can tell when it's ready.
const say = () => console.log(`  Local:   http://localhost:${PORT}/`);
setTimeout(
  () => server.listen(PORT, process.argv.includes('--quiet') ? undefined : say),
  process.argv.includes('--slow') ? 3000 : 0,
);

setTimeout(() => process.exit(0), 120_000);
