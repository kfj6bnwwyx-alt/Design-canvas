// A dev server the canvas starts from this project's `dev` script (e2e/devserver.spec.ts). It stops itself shortly
// after, so that the next test run finds nothing running, however the last one ended.

import http from 'node:http';

http
  .createServer((_req, res) => {
    res
      .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      .end('<!doctype html><h1>Started by the canvas</h1>');
  })
  .listen(5177, () => console.log('dev-script fixture on http://localhost:5177'));

setTimeout(() => process.exit(0), 8000);
