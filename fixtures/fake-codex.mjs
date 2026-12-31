#!/usr/bin/env node
// A stand-in for `codex` in tests: its app server's protocol, and no model. Asked to "run the tests" it asks first and says
// what it heard back; "move x to y" is a file change that moves one, made only once it's allowed; `gone` in a prompt, carrying on a conversation, is a conversation that no longer exists.
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';

const args = process.argv.slice(2);
// Installed and not signed in (e2e/agents.spec.ts).
if (args[0] === 'login' && process.env.FAKE_CODEX_SIGNED_OUT) process.exit(1);
if (args[0] === '--version' || args[0] === 'login' || args.includes('--help')) process.exit(0);

const send = (v) => console.log(JSON.stringify(v));
const note = (method, params) => send({ method, params });
let seq = 1000;
const waiting = new Map();
const ask = (method, params) =>
  new Promise((resolve) => {
    const id = ++seq;
    waiting.set(id, resolve);
    send({ id, method, params });
  });

async function turn(threadId, text) {
  const say = (delta) => note('item/agentMessage/delta', { itemId: 'm', delta });
  const move = /\bmove (\S+) to (\S+)/.exec(text);
  if (move) {
    const [from, to] = move.slice(1).map((file) => path.resolve(file));
    const plain = { path: from, kind: { type: 'update', move_path: null }, diff: '' };
    const item = { type: 'fileChange', id: 'f1', changes: [plain], status: 'inProgress' };
    note('item/started', { item });
    // It starts as an edit of the first file: where it goes comes after, as a patch still being written does.
    const changes = [{ ...plain, kind: { type: 'update', move_path: to } }];
    note('item/fileChange/patchUpdated', { threadId, itemId: 'f1', changes });
    const { decision } = await ask('item/fileChange/requestApproval', { threadId, itemId: 'f1' });
    const status = decision === 'accept' ? 'completed' : 'declined';
    if (status === 'completed') fs.renameSync(from, to);
    note('item/completed', { item: { ...item, changes, status } });
    say(`The move was ${status}.`);
  } else if (/\brun (the|them)\b/.test(text)) {
    const item = { type: 'commandExecution', id: 'c1', command: `/bin/zsh -lc 'npm test'`, status: 'inProgress' };
    note('item/started', { item });
    const { decision } = await ask('item/commandExecution/requestApproval', { itemId: 'c1', command: item.command });
    const status = decision === 'accept' ? 'completed' : 'declined';
    note('item/completed', { item: { ...item, status } });
    say(`The command was ${status}.`);
  } else {
    say(`Heard on ${threadId}: ${text}`);
  }
  note('turn/completed', { threadId, turn: { status: 'completed' } });
}

const handlers = {
  initialize: () => ({}),
  'config/read': () => ({ config: { mcp_servers: { theirs: { url: 'http://example.test' } } } }),
  'thread/start': () => ({ thread: { id: 'thread-1' } }),
  'thread/resume': ({ threadId }) => {
    if (threadId === 'thread-gone') throw new Error('no rollout found for that thread');
    return { thread: { id: threadId } };
  },
  'turn/start': ({ threadId, input }) => {
    turn(threadId, input[0].text);
    return {};
  },
};

createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line);
  if (!m.method) return waiting.get(m.id)?.(m.result);
  if (m.id === undefined) return;
  try {
    send({ id: m.id, result: handlers[m.method](m.params) });
  } catch (err) {
    send({ id: m.id, error: { code: 1, message: err.message } });
  }
});
