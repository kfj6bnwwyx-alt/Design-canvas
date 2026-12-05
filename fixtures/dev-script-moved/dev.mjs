// A dev server that comes up on another port than the canvas's `--target` says (5179, not 5178), and says so the way
// Vite does, colours and all (e2e/devserver.spec.ts). It stops itself shortly after, so that the next test run finds
// nothing running, however the last one ended.

import http from 'node:http';

const PORT = 5179;
const bold = (s) => `\u001b[1m${s}\u001b[22m`;

http
  .createServer((_req, res) => {
    res
      .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      .end('<!doctype html><h1>Came up on another port</h1>');
  })
  .listen(PORT, () => {
    console.log(`\n  ${bold('VITE')} v5.4.0  ready in ${bold(312)} ms\n`);
    console.log(`  \u001b[32m➜\u001b[39m  ${bold('Local')}:   \u001b[36mhttp://localhost:${bold(PORT)}/\u001b[39m`);
    console.log(`  \u001b[32m➜\u001b[39m  ${bold('Network')}: use ${bold('--host')} to expose`);
  });

setTimeout(() => process.exit(0), 15_000);
