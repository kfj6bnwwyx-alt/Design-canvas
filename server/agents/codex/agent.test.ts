import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { CANT_INSTALL, CANVAS_SYSTEM_PROMPT, LOOK_SYSTEM_PROMPT } from '../../claude/prompt.ts';
import { codexAgent } from './agent.ts';

/** Codex's app server as far as the start of a conversation, which it writes down. */
const FAKE = `#!${process.execPath}
const fs = require('node:fs');
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line);
  if (method === 'thread/start') fs.writeFileSync(__dirname + '/said.json', JSON.stringify({ params, args: process.argv }));
  if (id !== undefined) console.log(JSON.stringify({ id, result: method === 'thread/start' ? { thread: { id: 't' } } : {} }));
  if (method === 'turn/start') console.log(JSON.stringify({ method: 'turn/completed', params: { turn: { status: 'completed' } } }));
});
`;

it('tells an ordinary run what can’t be installed, and one that only looks that nothing works but reading', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-codex-agent-')));
  const bin = path.join(root, 'codex.cjs');
  await fs.writeFile(bin, FAKE, { mode: 0o755 });
  const said = async (look: boolean) => {
    const setup = { root, mcpUrl: 'http://127.0.0.1:1/mcp', token: 't', closedPorts: [], prompt: 'x', look };
    const approvals = { request: async () => ({ behavior: 'deny' as const, message: '' }) };
    await new Promise((onEnd) => codexAgent(bin).start({ ...setup, approvals }, { onEvent: () => {}, onEnd }));
    const { params, args } = JSON.parse(await fs.readFile(path.join(root, 'said.json'), 'utf8'));
    return { prompt: params.developerInstructions, writes: args.some((a: string) => a.includes('="write"')) };
  };
  expect(await said(false)).toEqual({ prompt: `${CANVAS_SYSTEM_PROMPT}\n${CANT_INSTALL}`, writes: true });
  expect(await said(true)).toEqual({ prompt: LOOK_SYSTEM_PROMPT, writes: false });
  await fs.rm(root, { recursive: true, force: true });
}, 20_000);
