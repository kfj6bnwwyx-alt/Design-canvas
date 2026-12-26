// The app of this fixture, on 5195: its page shows what the API on 5196 answers, asked when the page is, so that it
// says whether `--also api` started the API first (e2e/also.spec.ts). It stops itself after a while.

import fs from 'node:fs';
import http from 'node:http';

const PORT = 5195;

fs.mkdirSync('.pids', { recursive: true });
fs.writeFileSync('.pids/dev', String(process.pid));

const askApi = () =>
  fetch('http://localhost:5196/hello').then(
    (r) => r.text(),
    () => 'no API',
  );

// What the API answered as this script started.
askApi().then((said) => fs.writeFileSync('.pids/first', said));

http
  .createServer(async (_req, res) => {
    const said = await askApi();
    res
      .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      .end(`<!doctype html><h1>App with its API</h1><p id="api">${said}</p>`);
  })
  .listen(PORT, () => console.log(`ready on ${PORT}`));

setTimeout(() => process.exit(0), 120_000);
