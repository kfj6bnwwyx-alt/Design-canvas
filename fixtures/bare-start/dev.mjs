// The app `canvas` finds with no address (e2e/bareStart.spec.ts), on the port its script names. It stops itself after a
// while, so that the next run finds nothing running, however the last one ended.

import http from 'node:http';

const port = Number(process.argv[process.argv.indexOf('--port') + 1]);

http
  .createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><h1>The found app</h1>');
  })
  .listen(port, () => console.log(`Listening on http://localhost:${port}/`));

setTimeout(() => process.exit(0), 60_000);
