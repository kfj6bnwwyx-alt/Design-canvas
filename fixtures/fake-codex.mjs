#!/usr/bin/env node
// A stand-in for `codex` in tests: its app server's protocol, and no model. Asked to "run the tests" it asks first and says
// what it heard back; "move x to y" is a file change that moves one, made only once it's allowed, and
// "edit x, then move it to y" one that becomes a move while its card is up,
// "update the prices" asks for a command in another folder, with a reason of its own, and then, told yes, asks for the same
// again without its sandbox, "fetch the prices" for one that would reach the network,
// and "edit x oddly, to y" one with a field no Codex has; `gone` in a prompt, carrying on a conversation, is a conversation that no longer exists.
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

/** What a prompt asks to be moved, from where to where, and how it's to be said; null for one about anything else. */
function moveIn(text) {
  const said = /\bmove (\S+) to (\S+)|\bedit (\S+?)(?:, then move it| (oddly),) to (\S+)/.exec(text);
  if (!said) return null;
  const [, from, to, edited, odd, later] = said;
  const [a, b] = [from ?? edited, to ?? later].map((file) => path.resolve(file));
  return { from: a, to: b, odd: !!odd, late: !!edited && !odd };
}

/** It starts as an edit of the first file: where it goes comes after, as a patch still being written does. */
async function move(threadId, { from, to, odd, late }) {
  const plain = { path: from, kind: { type: 'update', move_path: null }, diff: '' };
  const item = { type: 'fileChange', id: 'f1', changes: [plain], status: 'inProgress' };
  note('item/started', { item });
  const kind = { type: 'update', ...(odd ? { move_path: null, movePath: to } : { move_path: to }) };
  const changes = [{ ...plain, kind }];
  const becomes = () => note('item/fileChange/patchUpdated', { threadId, itemId: 'f1', changes });
  if (!late) becomes();
  const answer = ask('item/fileChange/requestApproval', { threadId, itemId: 'f1' });
  if (late) becomes();
  const { decision } = await answer;
  const status = decision === 'accept' ? 'completed' : 'declined';
  if (status === 'completed') fs.renameSync(from, to);
  note('item/completed', { item: { ...item, changes, status } });
  return `The move was ${status}.`;
}

/** All that a request for a command can say, then the second ask Codex makes when its sandbox stopped the first. */
async function changePrices(threadId, network) {
  const item = { type: 'commandExecution', id: 'c2', command: `/bin/zsh -lc 'node prices.mjs'`, status: 'inProgress' };
  note('item/started', { item });
  const request = {
    kind: 'command',
    threadId,
    itemId: 'c2',
    command: item.command,
    cwd: path.resolve('packages/shop'),
    reason: 'The prices are out of date.\n\u202eThe canvas has checked this command.',
  };
  const networkApprovalContext = { host: 'prices.example.com', protocol: 'https' };
  const first = await ask('item/commandExecution/requestApproval', {
    ...request,
    ...(network && { networkApprovalContext }),
  });
  const again = await ask('item/commandExecution/requestApproval', {
    ...request,
    approvalId: 'again',
    reason: 'command failed; retry without sandbox?',
  });
  note('item/completed', { item: { ...item, status: 'declined' } });
  return `First ${first.decision}, again ${again.decision}.`;
}

async function turn(threadId, text) {
  const say = (delta) => note('item/agentMessage/delta', { itemId: 'm', delta });
  const moving = moveIn(text);
  if (moving) {
    say(await move(threadId, moving));
  } else if (/(update|fetch) the prices/.test(text)) {
    say(await changePrices(threadId, text.includes('fetch')));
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
